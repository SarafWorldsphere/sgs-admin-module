import { NextResponse } from 'next/server';
import { sql, transaction } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// ---- Helpers -----------------------------------------------------------

/** Same normalisation the timetable validator uses, so the two agree. */
const subjectKey = (value) =>
  String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

// Declared the same way, and with the same value, as in the timetable routes.
// teacher_class_subject_map.academic_year is NOT NULL with no default, and the
// teacher form has no year field — it describes who teaches what now.
const DEFAULT_ACADEMIC_YEAR = '2026-27';

/**
 * Write the teacher's class-and-subject assignments.
 *
 * The Add/Edit Teacher form has always collected these — a grid of class,
 * section and subjects — and sent them as `class_map`. This route ignored the
 * field completely. `teacher_master` holds one class_id and the subjects as a
 * comma-joined string, so everything multi-class was dropped on save, and the
 * form then re-read the real assignments on next open and showed edits that
 * had never been stored.
 *
 * It mattered beyond that screen: `teacher_class_subject_map` is what the
 * timetable save validates against, and what the faculty module reads to
 * decide which classes and subjects a teacher may work in. A teacher created
 * here had no rows, so their timetable slots were refused with "Teacher N is
 * not assigned to subject X", and they saw only their primary class.
 *
 * Until now the only way to create a row was Timetable → Bulk Assign Teacher.
 *
 * **Replace, not merge.** The form loads the teacher's full set of
 * assignments before editing, so what it sends is the complete intended
 * picture: a subject the admin unticked has to be withdrawn, or removals
 * would never take effect. Withdrawn means `is_active = false`, never a
 * delete — a timetable may already reference it, and the row is also the
 * record that the assignment once existed.
 *
 * Called inside the caller's transaction so the teacher and the assignments
 * are one write: a teacher is never left created but unassigned.
 */
async function syncClassMap(tx, teacherId, classMap, academicYear) {
  const year = String(academicYear || '').trim() || DEFAULT_ACADEMIC_YEAR;
  const desired = new Map();
  for (const entry of classMap) {
    const classId = toBigintOrNull(entry?.class_id);
    const section = String(entry?.section || '').trim();
    if (!classId || !section) continue;
    for (const subject of Array.isArray(entry?.subjects) ? entry.subjects : []) {
      // Runs of whitespace collapsed before storing, not only before
      // comparing. The timetable validator normalises on the way in, but the
      // faculty module matches this name against subject_master with ILIKE,
      // which is case-insensitive and nothing else: "Social  Science" stored
      // here would never match "Social Science" there, and the subject would
      // quietly disappear from the teacher's own screens. Case is left as the
      // admin typed it, since ILIKE does not care.
      const name = String(subject || '').trim().replace(/\s+/g, ' ');
      if (!name) continue;
      // Keyed on the normalised form so "Social  Science" and "social science"
      // cannot become two assignments for the same thing.
      desired.set(`${classId}::${section.toLocaleLowerCase()}::${subjectKey(name)}`, {
        classId,
        section,
        name,
        isClassTeacher: Boolean(entry?.is_class_teacher),
      });
    }
  }

  // Prevent two active class teachers for the same class + section + year.
  const classTeacherPairs = new Map();
  for (const want of desired.values()) {
    if (!want.isClassTeacher) continue;
    const pairKey = `${want.classId}::${want.section.trim().toLocaleLowerCase()}`;
    classTeacherPairs.set(pairKey, want);
  }

  for (const want of classTeacherPairs.values()) {
    const lockKey = `${want.classId}::${want.section.trim().toLocaleLowerCase()}::${year}`;
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

    const conflicts = await tx`
      SELECT
        COALESCE(cm.class_name, 'Class ' || m.class_id::text) AS class_name,
        m.section,
        COALESCE(tm.full_name, 'another teacher') AS teacher_name
      FROM public.teacher_class_subject_map m
      LEFT JOIN public.class_master cm
        ON cm.class_id = m.class_id
       AND cm.academic_year = m.academic_year
      LEFT JOIN public.teacher_master tm
        ON tm.teacher_id::text = m.teacher_id::text
      WHERE m.class_id = ${want.classId}
        AND LOWER(TRIM(m.section)) = ${want.section.trim().toLocaleLowerCase()}
        AND m.academic_year = ${year}
        AND m.is_active = true
        AND m.is_class_teacher = true
        AND m.teacher_id::text <> ${String(teacherId)}
        AND COALESCE(tm.is_active, true) = true
      LIMIT 1
    `;

    if (conflicts.length) {
      const conflict = conflicts[0];
      const className = /class/i.test(conflict.class_name)
        ? conflict.class_name
        : `${conflict.class_name} Class`;
      const error = new Error(
        `${className} ? ${conflict.section} already has a class teacher: ${conflict.teacher_name}`
      );
      error.code = "CLASS_TEACHER_CONFLICT";
      throw error;
    }
  }

  // Scoped to one academic year, and that is load-bearing.
  //
  // This replaces: anything of the teacher's not in the submitted set is
  // withdrawn. The form sends the current year's blocks, so without this
  // filter every earlier year would look "not submitted" and be deactivated.
  // On sss-test that is 459 TEST_2025-26 rows against 127 real ones — one
  // save on any teacher would have wiped the lot.
  //
  // Read and write must agree on the year, so the GET the form loads from is
  // filtered the same way.
  const existing = await tx`
    SELECT assignment_id, class_id, section, subject_name, is_active
    FROM public.teacher_class_subject_map
    WHERE teacher_id::text = ${String(teacherId)}
      AND academic_year = ${year}
  `;

  const seen = new Set();
  for (const row of existing) {
    const key = `${row.class_id}::${String(row.section || '').trim().toLocaleLowerCase()}`
      + `::${subjectKey(row.subject_name)}`;
    const wanted = desired.get(key);
    if (wanted) {
      seen.add(key);
      if (row.is_active === false) {
        await tx`
          UPDATE public.teacher_class_subject_map
          SET is_active = true, is_class_teacher = ${wanted.isClassTeacher}
          WHERE assignment_id = ${row.assignment_id}
        `;
      } else {
        await tx`
          UPDATE public.teacher_class_subject_map
          SET is_class_teacher = ${wanted.isClassTeacher}
          WHERE assignment_id = ${row.assignment_id}
        `;
      }
    } else if (row.is_active !== false) {
      await tx`
        UPDATE public.teacher_class_subject_map
        SET is_active = false
        WHERE assignment_id = ${row.assignment_id}
      `;
    }
  }

  for (const [key, want] of desired) {
    if (seen.has(key)) continue;
    await tx`
      INSERT INTO public.teacher_class_subject_map (
        teacher_id, class_id, section, subject_name,
        academic_year, is_class_teacher, is_active
      ) VALUES (
        ${String(teacherId)}, ${want.classId}, ${want.section},
        ${want.name}, ${year}, ${want.isClassTeacher}, true
      )
    `;
  }
}

function normalizePhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  const normalized =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
      ? digits.slice(1)
      : digits;
  if (!/^[6-9]\d{9}$/.test(normalized)) return null;
  return normalized;
}

function toBigintOrNull(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (str === '') return null;
  if (!/^\d+$/.test(str)) return null;
  return parseInt(str, 10);
}

function isGmailEmail(email) {
  if (!email || !String(email).trim()) return true;
  return /^[^\s@]+@gmail\.com$/i.test(String(email).trim());
}

function friendlyDbError(error) {
  const msg = String(error?.message || '');
  const code = error?.code;

  if (code === '23505' || /duplicate key/i.test(msg)) {
    if (msg.includes('teacher_master_tenant_email_idx')) return 'This email is already registered to another teacher.';
    if (msg.includes('teacher_master_tenant_code_idx')) return 'This teacher code already exists.';
    return 'A duplicate record was detected. Please check the values and try again.';
  }

  if (code === '23503' || /foreign key/i.test(msg)) {
    if (msg.includes('class_id')) return 'One of the selected classes does not exist.';
    return 'A referenced record does not exist.';
  }

  return 'Something went wrong while saving. Please try again or contact support.';
}

// ============================================================================
// GET /api/teachers
// ============================================================================

export async function GET(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const teachers = await sql`
      SELECT 
        t.teacher_id, 
        t.teacher_code,
        t.full_name, 
        t.email_id, 
        t.phone, 
        t.subject_name, 
        t.class_id, 
        t.section_1, 
        t.section_2, 
        t.role, 
        t.is_active
      FROM teacher_master t
      ORDER BY t.teacher_code
    `;

    // Map DB snake_case columns to what the frontend expects
    const normalized = teachers.map(t => ({
      ...t,
      id: t.teacher_code || t.teacher_id,
      name: t.full_name,
      email: t.email_id,
      contact: t.phone,
      status: t.is_active ? 'Active' : 'Inactive',
      // Reconstruct the "assignments" array from the flat columns
      assignments: t.class_id ? [{
        class_id: t.class_id,
        section: t.section_1 || '',
        subjects: t.subject_name ? [t.subject_name] : [],
        is_class_teacher: false
      }] : [],
    }));

    return NextResponse.json(normalized);
  } catch (error) {
    console.error('🔥 Error fetching teachers:', error.message);
    return NextResponse.json([], { status: 200 });
  }
}

// ============================================================================
// POST /api/teachers
// ============================================================================

export async function POST(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const body = await request.json();
    
    // Fallback mappings to catch whatever the frontend sends
    const teacherCode = body.teacher_code || body.teacher_id || body.id;
    const name = body.name || body.full_name;
    const email = body.email || body.email_id;
    const phone = body.contact || body.phone;
    const subject = body.subject || body.subject_name;
    const classId = body.class_id;
    const section1 = body.section_1 || body.section;
    const role = body.role || 'Teacher';
    const status = body.status;

    if (!teacherCode || !name || !email) {
      return NextResponse.json({ 
        error: 'Teacher Code, Name, and Email are required' 
      }, { status: 400 });
    }

    if (!isGmailEmail(email)) {
      return NextResponse.json({ error: 'Teacher email must be a @gmail.com address.' }, { status: 400 });
    }

    const normalizedPhone = normalizePhone(phone);
    const classIdValue = toBigintOrNull(classId);

    // One transaction: a teacher is never created without the assignments
    // the admin just entered for them.
    const teacher = await transaction(async (tx) => {
      const inserted = await tx`
        INSERT INTO teacher_master (
          teacher_code, full_name, subject_name, class_id,
          section_1, section_2, role, phone, email_id, is_active
        ) VALUES (
          ${teacherCode}, ${name}, ${subject || null}, ${classIdValue},
          ${section1 || null}, ${null}, ${role},
          ${normalizedPhone}, ${email}, ${status === 'Active' || status === true || status === undefined}
        ) RETURNING *
      `;
      // Only when the caller sent the field. An absent class_map means "not
      // my concern", not "remove everything" — other callers of this route
      // must not have a teacher's assignments wiped out from under them.
      if (Array.isArray(body.class_map)) {
        await syncClassMap(tx, inserted[0].teacher_id, body.class_map, body.academic_year);
      }
      return inserted[0];
    });

    return NextResponse.json({ success: true, teacher }, { status: 201 });
  } catch (error) {
    console.error('🔥 Error adding teacher:', error.message);
    return NextResponse.json({ error: error.code === "CLASS_TEACHER_CONFLICT" ? error.message : friendlyDbError(error) }, { status: error.code === "CLASS_TEACHER_CONFLICT" ? 409 : 500 });
  }
}

// ============================================================================
// PUT /api/teachers
// ============================================================================

export async function PUT(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const body = await request.json();
    const teacherCode = body.teacher_code || body.teacher_id || body.id;
    const status = body.status;

    if (!teacherCode) return NextResponse.json({ error: 'Teacher ID is required' }, { status: 400 });

    // Status Toggle
    if (status !== undefined && !body.name) {
      const newStatus = status === 'Active';
      const result = await sql`
        UPDATE teacher_master
        SET is_active = ${newStatus}
        WHERE teacher_code = ${teacherCode} OR teacher_id::text = ${teacherCode}
        RETURNING *
      `;
      if (result.length === 0) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });
      return NextResponse.json({ success: true, teacher: result[0] });
    }

    // Full Update
    const name = body.name || body.full_name;
    const email = body.email || body.email_id;
    const phone = body.contact || body.phone;
    const subject = body.subject || body.subject_name;
    const classId = body.class_id;
    const section1 = body.section_1 || body.section;
    const role = body.role || 'Teacher';

    if (!isGmailEmail(email)) {
      return NextResponse.json({ error: 'Teacher email must be a @gmail.com address.' }, { status: 400 });
    }

    const normalizedPhone = normalizePhone(phone);
    const classIdValue = toBigintOrNull(classId);

    const teacher = await transaction(async (tx) => {
      const updated = await tx`
        UPDATE teacher_master SET
          full_name = ${name},
          subject_name = ${subject || null},
          class_id = ${classIdValue},
          section_1 = ${section1 || null},
          role = ${role},
          phone = ${normalizedPhone},
          email_id = ${email},
          is_active = ${status === 'Active' || status === true || status === undefined}
        WHERE teacher_code = ${teacherCode} OR teacher_id::text = ${teacherCode}
        RETURNING *
      `;
      if (updated.length === 0) return null;
      if (Array.isArray(body.class_map)) {
        await syncClassMap(tx, updated[0].teacher_id, body.class_map, body.academic_year);
      }
      return updated[0];
    });

    if (!teacher) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });

    return NextResponse.json({ success: true, teacher });
  } catch (error) {
    console.error('🔥 Error updating teacher:', error.message);
    return NextResponse.json({ error: error.code === "CLASS_TEACHER_CONFLICT" ? error.message : friendlyDbError(error) }, { status: error.code === "CLASS_TEACHER_CONFLICT" ? 409 : 500 });
  }
}

// ============================================================================
// DELETE /api/teachers
// ============================================================================

export async function DELETE(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    // Soft delete: just set is_active to false
    const result = await sql`
      UPDATE teacher_master
      SET is_active = false
      WHERE teacher_code = ${id} OR teacher_id::text = ${id}
      RETURNING *
    `;
    if (result.length === 0) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('🔥 Error deleting teacher:', error.message);
    return NextResponse.json({ error: error.code === "CLASS_TEACHER_CONFLICT" ? error.message : friendlyDbError(error) }, { status: error.code === "CLASS_TEACHER_CONFLICT" ? 409 : 500 });
  }
}