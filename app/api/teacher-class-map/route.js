import { NextResponse } from 'next/server';
import { sql, transaction } from '../../../lib/db';
import {
  getAuthenticatedTenantId,
  requireTenantColumn,
  tenantErrorResponse,
} from '../../../lib/timetable-tenant';

const subjectKey = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

// Declared the same way, and with the same value, as in the timetable routes.
const DEFAULT_ACADEMIC_YEAR = '2026-27';

// GET /api/teacher-class-map?teacher_id=T001
// Returns the teacher's class map rows (Active only).
export async function GET(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { tenantId } = auth;
    await Promise.all([
      requireTenantColumn('teacher_class_subject_map'),
      requireTenantColumn('teacher_master'),
    ]);

    const { searchParams } = new URL(request.url);
    const teacherId = (searchParams.get('teacher_id') || '').trim();
    // One year at a time. The teacher form renders a block per class-section
    // returned here, and without this it showed every year at once — eight
    // blocks for a teacher with two real ones, six of them left over from the
    // TEST_2025-26 seed. More blocks is not just clutter: the save replaces
    // what it is given, so the more rows on screen the easier it is to
    // rewrite the wrong one.
    const academicYear =
      String(searchParams.get('academic_year') || '').trim() || DEFAULT_ACADEMIC_YEAR;

    if (!teacherId) {
      return NextResponse.json({ error: 'teacher_id is required' }, { status: 400 });
    }

    const teacherRows = await sql`
      SELECT teacher_id::text AS teacher_id
      FROM public.teacher_master
      WHERE tenant_id = ${tenantId}
        AND (teacher_id::text = ${teacherId} OR teacher_code = ${teacherId})
      LIMIT 1
    `;
    if (teacherRows.length === 0) {
      return NextResponse.json({ error: 'Teacher not found for this school.' }, { status: 404 });
    }

    // assignment_id and is_active, not map_id and record_status: this table
    // is the SaaS one and never had those columns. The query failed on every
    // call, and the catch below turned the failure into an empty 200 — so the
    // screen said the teacher had no classes instead of saying it broke.
    const rows = await sql`
      SELECT
        assignment_id,
        teacher_id,
        class_id,
        section,
        subject_name,
        is_class_teacher,
        is_active
      FROM public.teacher_class_subject_map
      WHERE tenant_id = ${tenantId}
        AND teacher_id::text = ${teacherRows[0].teacher_id}
        AND academic_year = ${academicYear}
        AND (is_active IS NULL OR is_active)
      ORDER BY class_id, section, subject_name
    `;

    return NextResponse.json(Array.isArray(rows) ? rows : []);
  } catch (error) {
    console.error('Error fetching teacher class map:', error);
    const scopedError = tenantErrorResponse(error);
    // 500, not an empty 200. "No classes" and "the query broke" are different
    // answers and the caller cannot tell them apart from [].
    return NextResponse.json(
      { error: scopedError?.message || 'Could not load the teacher class map. Please try again.' },
      { status: scopedError?.status || 500 }
    );
  }
}

export async function POST(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { tenantId } = auth;
    await Promise.all([
      requireTenantColumn('teacher_class_subject_map'),
      requireTenantColumn('teacher_master'),
      requireTenantColumn('class_master'),
      requireTenantColumn('student_master'),
      requireTenantColumn('subject_master'),
    ]);

    const body = await request.json();
    const requestedTeacherId = String(body?.teacher_id || '').trim();
    const requestedSubject = String(body?.subject_name || '').trim();
    const requestedTargets = Array.isArray(body?.assignments) ? body.assignments : [];
    if (!requestedTeacherId || !requestedSubject || requestedTargets.length === 0) {
      return NextResponse.json(
        { error: 'teacher_id, subject_name, and at least one class-section assignment are required.' },
        { status: 400 }
      );
    }

    const teacherRows = await sql`
      SELECT teacher_id
      FROM public.teacher_master
      WHERE tenant_id = ${tenantId}
        AND (teacher_id::text = ${requestedTeacherId} OR teacher_code = ${requestedTeacherId})
        AND is_active = true
      LIMIT 1
    `;
    if (teacherRows.length === 0) {
      return NextResponse.json({ error: 'The selected teacher is not active in this school.' }, { status: 404 });
    }
    const teacherId = String(teacherRows[0].teacher_id);

    const targets = [];
    const seen = new Set();
    for (const target of requestedTargets) {
      const classId = Number(target?.class_id);
      const section = String(target?.section || '').trim();
      if (!Number.isInteger(classId) || classId <= 0 || !section) {
        return NextResponse.json({ error: 'Each assignment needs a valid class and section.' }, { status: 400 });
      }
      const key = `${classId}::${section.toLocaleLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const classRows = await sql`
        SELECT c.class_id
        FROM public.class_master c
        WHERE c.tenant_id = ${tenantId}
          AND c.class_id = ${classId}
          AND (
            lower(trim(COALESCE(c.section_name, ''))) = lower(${section})
            OR EXISTS (
              SELECT 1
              FROM public.student_master s
              WHERE s.tenant_id = ${tenantId}
                AND s.class_id = c.class_id
                AND lower(trim(s.section)) = lower(${section})
                AND s.record_status IN ('Active', 'Inactive')
            )
          )
        LIMIT 1
      `;
      if (classRows.length === 0) {
        return NextResponse.json(
          { error: `Section ${section} is not available in class ${classId}.` },
          { status: 400 }
        );
      }

      const subjectRows = await sql`
        SELECT subject_name
        FROM public.subject_master
        WHERE tenant_id = ${tenantId}
          AND class_id = ${classId}
          AND regexp_replace(lower(trim(subject_name)), '[[:space:]]+', ' ', 'g') = ${subjectKey(requestedSubject)}
          AND (record_status IS NULL OR record_status = 'Active')
        LIMIT 1
      `;
      if (subjectRows.length === 0) {
        return NextResponse.json(
          { error: `Subject "${requestedSubject}" is not active in class ${classId}.` },
          { status: 400 }
        );
      }

      targets.push({
        class_id: classId,
        section,
        subject_name: subjectRows[0].subject_name,
      });
    }

    const academicYear = String(body?.academic_year || '').trim() || DEFAULT_ACADEMIC_YEAR;

    let created = 0;
    let reactivated = 0;
    await transaction(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      for (const target of targets) {
        const existing = await tx`
          SELECT assignment_id, is_active
          FROM public.teacher_class_subject_map
          WHERE tenant_id = ${tenantId}
            AND teacher_id::text = ${teacherId}
            AND class_id = ${target.class_id}
            AND lower(trim(section)) = lower(${target.section})
            AND regexp_replace(lower(trim(subject_name)), '[[:space:]]+', ' ', 'g') = ${subjectKey(target.subject_name)}
          LIMIT 1
          FOR UPDATE
        `;
        if (existing.length > 0) {
          if (existing[0].is_active === false) {
            await tx`
              UPDATE public.teacher_class_subject_map
              SET is_active = true
              WHERE tenant_id = ${tenantId}
                AND assignment_id = ${existing[0].assignment_id}
            `;
            reactivated += 1;
          }
          continue;
        }

        // academic_year is NOT NULL with no default, and was omitted here —
        // so every Bulk Assign failed with a 23502 and the screen showed the
        // generic "could not save" message. It is the reason teachers had no
        // assignments even though this is the screen for creating them.
        await tx`
          INSERT INTO public.teacher_class_subject_map (
            tenant_id, teacher_id, class_id, section, subject_name,
            academic_year, is_class_teacher, is_active
          ) VALUES (
            ${tenantId}, ${teacherId}, ${target.class_id}, ${target.section},
            ${target.subject_name}, ${academicYear}, false, true
          )
        `;
        created += 1;
      }
    });

    return NextResponse.json({ success: true, created, reactivated, skipped: targets.length - created - reactivated });
  } catch (error) {
    console.error('Error creating bulk teacher assignments:', error);
    const scopedError = tenantErrorResponse(error);
    return NextResponse.json(
      { error: scopedError?.message || 'Could not save teacher assignments. Please try again.' },
      { status: scopedError?.status || 500 }
    );
  }
}