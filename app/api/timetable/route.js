import { NextResponse } from 'next/server';
import { sql, transaction } from '../../../lib/db';
import {
  getAuthenticatedTenantId,
  requireTenantColumn,
  tenantErrorResponse,
} from '../../../lib/timetable-tenant';

const DEFAULT_ACADEMIC_YEAR = '2026-27';
const ACTIVITY_NAMES = new Set(['GAMES', 'LIBRARY', 'LAB']);

const subjectKey = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

function isActivity(slot) {
  return ACTIVITY_NAMES.has(String(slot.activity_type || '').trim().toUpperCase())
    || ACTIVITY_NAMES.has(String(slot.subject_name || '').trim().toUpperCase());
}

async function getActiveSubjects(classId, tenantId) {
  return sql`
    SELECT subject_name
    FROM public.subject_master
    WHERE tenant_id = ${tenantId}
      AND class_id = ${classId}
      AND (record_status IS NULL OR record_status = 'Active')
      AND subject_name IS NOT NULL
      AND trim(subject_name) <> ''
    ORDER BY subject_name
  `;
}

// `timetable` and `period_master` are the SaaS tables and they have no
// record_status column — soft delete is not part of this schema; the save
// below replaces a class-section's week outright. The legacy single-school
// tables (sgs_timetable, sgs_period_master) do have it, and these queries
// were written against those, so every read and the insert failed with
// `column "record_status" does not exist` and the screen showed nothing.
//
// The student module reads these same unprefixed tables, so admin and
// student agree. See docs/timetable-schema.md.

// ============================================================================
// GET /api/timetable
// ============================================================================

export async function GET(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { tenantId } = auth;
    await Promise.all([
      requireTenantColumn('timetable'),
      requireTenantColumn('period_master'),
      requireTenantColumn('subject_master'),
      requireTenantColumn('class_master'),
      requireTenantColumn('teacher_master'),
    ]);

    const { searchParams } = new URL(request.url);
    const classIdParam = searchParams.get('class_id');
    const sectionParam = searchParams.get('section');
    const academicYear = (searchParams.get('academic_year') || DEFAULT_ACADEMIC_YEAR).trim();

    if (!classIdParam) {
      return NextResponse.json({ error: 'class_id is required' }, { status: 400 });
    }
    if (!sectionParam || !sectionParam.trim()) {
      return NextResponse.json({ error: 'section is required' }, { status: 400 });
    }

    const classId = parseInt(classIdParam, 10);
    if (isNaN(classId)) {
      return NextResponse.json({ error: 'Invalid class_id' }, { status: 400 });
    }
    const section = sectionParam.trim();
    const classRows = await sql`
      SELECT class_id
      FROM public.class_master
      WHERE tenant_id = ${tenantId}
        AND class_id = ${classId}
      LIMIT 1
    `;
    if (classRows.length === 0) {
      return NextResponse.json({ error: 'Class not found for this school.' }, { status: 404 });
    }

    const periodRows = await sql`
      SELECT 
        period_id, period_no, period_label, start_time, end_time, is_teaching, schedule_type
      FROM public.period_master
      WHERE tenant_id = ${tenantId}
        AND academic_year = ${academicYear}
        AND schedule_type = 'full'
      ORDER BY period_no
    `;

    const subjectRows = await getActiveSubjects(classId, tenantId);
    const canonicalSubjects = new Map(
      subjectRows.map((row) => [subjectKey(row.subject_name), row.subject_name])
    );
    const periods = periodRows.map((p) => ({
      period_id: p.period_id,
      period_no: p.period_no,
      label: p.period_label,
      start_time: formatTime(p.start_time),
      end_time: formatTime(p.end_time),
      is_teaching: p.is_teaching === true,
    }));

    const slotRows = await sql`
      SELECT 
        day_of_week,
        period_no,
        subject_name,
        teacher_id
      FROM public.timetable
      WHERE tenant_id = ${tenantId}
        AND academic_year = ${academicYear}
        AND class_id = ${classId}
        AND section = ${section}
      ORDER BY day_of_week, period_no
    `;

    const teacherIds = Array.from(new Set(slotRows.map((r) => r.teacher_id).filter(Boolean)));
    let teacherNameById = new Map();
    if (teacherIds.length > 0) {
      const teacherRows = await sql`
        SELECT teacher_id::text AS teacher_id, full_name
        FROM public.teacher_master
        -- Cast both sides: teacher_master.teacher_id is bigint, but
        -- timetable.teacher_id is text and holds staff codes as well as
        -- numbers. The student module joins these the same way.
        --
        -- ANY(array) rather than IN with a list helper. The sql exported by
        -- lib/db.js is a wrapper around postgres.js, not postgres.js itself,
        -- so the helper forms are unavailable: a list passed that way arrives
        -- as one ordinary bind parameter and the statement fails to parse.
        WHERE tenant_id = ${tenantId}
          AND teacher_id::text = ANY(${teacherIds})
      `;
      teacherNameById = new Map(teacherRows.map((t) => [t.teacher_id, t.full_name]));
    }

    const byDay = new Map();
    for (const r of slotRows) {
      if (!byDay.has(r.day_of_week)) byDay.set(r.day_of_week, []);
      const canonicalSubject = canonicalSubjects.get(subjectKey(r.subject_name));
      const isActivitySlot = ACTIVITY_NAMES.has(String(r.subject_name || '').trim().toUpperCase());
      byDay.get(r.day_of_week).push({
        period_no: r.period_no,
        subject_name: canonicalSubject || r.subject_name,
        teacher_id: r.teacher_id,
        teacher_name: teacherNameById.get(r.teacher_id) || null,
        activity_type: isActivitySlot ? String(r.subject_name).trim().toLowerCase() : null,
        subject_warning: !canonicalSubject && !isActivitySlot
          ? `"${r.subject_name}" is not in this class's active subject list.`
          : null,
      });
    }

    const dayNames = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' };
    const days = [1, 2, 3, 4, 5, 6].map((dow) => ({
      day_of_week: dow,
      day_name: dayNames[dow],
      slots: byDay.get(dow) || [],
    }));

    return NextResponse.json({
      academic_year: academicYear,
      class_id: classId,
      section,
      schedule_type: 'full',
      periods,
      subjects: subjectRows.map((row) => row.subject_name),
      days,
    });
  } catch (error) {
    console.error('Error fetching timetable:', error);
    const scopedError = tenantErrorResponse(error);
    return NextResponse.json(
      { error: scopedError?.message || 'Could not load timetable. Please try again.' },
      { status: scopedError?.status || 500 }
    );
  }
}

// ============================================================================
// PUT /api/timetable
// Saves the full grid for ONE class-section, atomically.
// Rejects (409) if any teacher in the submitted grid is already booked
// somewhere else in the DB for the same (day_of_week, period_no).
// ============================================================================

export async function PUT(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { tenantId } = auth;
    await Promise.all([
      requireTenantColumn('timetable'),
      requireTenantColumn('subject_master'),
      requireTenantColumn('teacher_class_subject_map'),
      requireTenantColumn('class_master'),
    ]);

    const body = await request.json();
    const {
      academic_year,
      class_id,
      section,
      slots,
    } = body;

    // ---- Basic validation ----
    if (!class_id) {
      return NextResponse.json({ error: 'class_id is required' }, { status: 400 });
    }
    if (!section || !String(section).trim()) {
      return NextResponse.json({ error: 'section is required' }, { status: 400 });
    }
    const year = (academic_year || DEFAULT_ACADEMIC_YEAR).trim();
    const classId = parseInt(class_id, 10);
    if (isNaN(classId)) {
      return NextResponse.json({ error: 'Invalid class_id' }, { status: 400 });
    }
    const sectionStr = String(section).trim();
    const classRows = await sql`
      SELECT class_id
      FROM public.class_master
      WHERE tenant_id = ${tenantId}
        AND class_id = ${classId}
      LIMIT 1
    `;
    if (classRows.length === 0) {
      return NextResponse.json({ error: 'Class not found for this school.' }, { status: 404 });
    }

    const subjects = await getActiveSubjects(classId, tenantId);
    const subjectNames = new Map(subjects.map((row) => [subjectKey(row.subject_name), row.subject_name]));
    const assignments = await sql`
      SELECT teacher_id::text AS teacher_id, subject_name
      FROM public.teacher_class_subject_map
      WHERE tenant_id = ${tenantId}
        AND class_id = ${classId}
        AND section = ${sectionStr}
        AND (is_active IS NULL OR is_active)
    `;
    const assignmentKeys = new Set(
      assignments.map((row) => `${subjectKey(row.subject_name)}::${String(row.teacher_id)}`)
    );

    if (!Array.isArray(slots)) {
      return NextResponse.json({ error: 'slots must be an array' }, { status: 400 });
    }

    // ---- Normalize slots ----
    const normalizedSlots = [];
    for (const s of slots) {
      const dow = parseInt(s.day_of_week, 10);
      const pno = parseInt(s.period_no, 10);
      let subj = s.subject_name ? String(s.subject_name).trim() : '';
      const tid = s.teacher_id ? String(s.teacher_id).trim() : '';
      const activity = isActivity(s);

      if (!dow || dow < 1 || dow > 6) {
        return NextResponse.json(
          { error: `Invalid day_of_week: ${s.day_of_week}` },
          { status: 400 }
        );
      }
      if (isNaN(pno)) {
        return NextResponse.json(
          { error: `Invalid period_no for day ${dow}` },
          { status: 400 }
        );
      }
      if (!subj || (!tid && !activity)) {
        return NextResponse.json(
          { error: `Slot for day ${dow} period ${pno} needs both a subject and a teacher.` },
          { status: 400 }
        );
      }

      if (!activity) {
        const canonicalSubject = subjectNames.get(subjectKey(subj));
        if (!canonicalSubject) {
          return NextResponse.json(
            { error: `Subject "${subj}" is not active in subject_master for class ${classId}.` },
            { status: 400 }
          );
        }
        subj = canonicalSubject;
        if (!assignmentKeys.has(`${subjectKey(subj)}::${tid}`)) {
          return NextResponse.json(
            { error: `Teacher ${tid} is not assigned to subject "${subj}" in this class and section.` },
            { status: 400 }
          );
        }
      }

      normalizedSlots.push({
        day_of_week: dow,
        period_no: pno,
        subject_name: subj,
        teacher_id: activity ? (tid || 'ACTIVITY') : tid,
        activity,
      });
    }

    // ---- Reject duplicate (day, period) within the payload ----
    const seen = new Set();
    for (const s of normalizedSlots) {
      const k = `${s.day_of_week}::${s.period_no}`;
      if (seen.has(k)) {
        return NextResponse.json(
          { error: `Duplicate slot for day ${s.day_of_week} period ${s.period_no} in the submitted grid.` },
          { status: 400 }
        );
      }
      seen.add(k);
    }

    // ---- In-payload teacher clash check (same teacher, same day+period) ----
    const teacherSlotMap = new Map(); // teacherId::day::period -> count
    for (const s of normalizedSlots) {
      if (s.activity) continue;
      const k = `${s.teacher_id}::${s.day_of_week}::${s.period_no}`;
      teacherSlotMap.set(k, (teacherSlotMap.get(k) || 0) + 1);
    }
    const inPayloadClashes = [];
    for (const [k, count] of teacherSlotMap.entries()) {
      if (count > 1) {
        const [tid, dow, pno] = k.split('::');
        inPayloadClashes.push({
          teacher_id: tid,
          day_of_week: Number(dow),
          period_no: Number(pno),
          reason: 'Teacher scheduled for two subjects in the same slot',
        });
      }
    }
    if (inPayloadClashes.length > 0) {
      return NextResponse.json(
        {
          error: 'Teacher is double-booked in the submitted timetable.',
          clashes: inPayloadClashes,
        },
        { status: 409 }
      );
    }

    // ---- DB clash check: any teacher in this payload already booked elsewhere? ----
    // Exclude the class-section we're writing (its rows are getting replaced).
    const teacherSlots = normalizedSlots.filter((slot) => !slot.activity);
    if (teacherSlots.length > 0) {
      const teacherIds = Array.from(new Set(teacherSlots.map((s) => s.teacher_id)));

      const dbBookings = await sql`
        SELECT 
          t.teacher_id,
          t.day_of_week,
          t.period_no,
          t.class_id,
          t.section,
          c.class_name,
          tm.full_name AS teacher_name,
          p.period_label
        FROM public.timetable t
        LEFT JOIN public.class_master c
          ON c.class_id = t.class_id
          AND c.tenant_id = ${tenantId}
        LEFT JOIN public.teacher_master tm
          ON tm.teacher_id::text = t.teacher_id
          AND tm.tenant_id = ${tenantId}
        LEFT JOIN public.period_master p
          ON p.tenant_id = ${tenantId}
          AND p.academic_year = t.academic_year
          AND p.period_no = t.period_no
          AND p.schedule_type = 'full'
        WHERE t.tenant_id = ${tenantId}
          AND t.academic_year = ${year}
          -- ANY(array), not IN with a list helper, for the same reason as
          -- the teacher-name lookup above. This path only runs once a class
          -- has saved slots, so it had never been reached.
          AND t.teacher_id = ANY(${teacherIds})
          AND NOT (t.class_id = ${classId} AND t.section = ${sectionStr})
      `;

      // Build a lookup: teacherId::day::period -> conflicting booking
      const conflictMap = new Map();
      for (const b of dbBookings) {
        const k = `${b.teacher_id}::${b.day_of_week}::${b.period_no}`;
        conflictMap.set(k, b);
      }

      const dbClashes = [];
      for (const s of teacherSlots) {
        const k = `${s.teacher_id}::${s.day_of_week}::${s.period_no}`;
        const conflict = conflictMap.get(k);
        if (conflict) {
          dbClashes.push({
            teacher_id: s.teacher_id,
            day_of_week: s.day_of_week,
            period_no: s.period_no,
            conflict_class_id: conflict.class_id,
            conflict_section: conflict.section,
            conflict_class_name: conflict.class_name || String(conflict.class_id),
            teacher_name: conflict.teacher_name || null,
            period_label: conflict.period_label || `Period ${conflict.period_no}`,
          });
        }
      }

      if (dbClashes.length > 0) {
        const dayNames = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' };
        const readable = dbClashes
          .map((c) => `${c.teacher_name ? `${c.teacher_name} (${c.teacher_id})` : c.teacher_id} is already booked on ${dayNames[c.day_of_week]}, ${c.period_label} in ${c.conflict_class_name} ${c.conflict_section}`)
          .join('; ');
        return NextResponse.json(
          {
            error: `Teacher clash detected: ${readable}`,
            clashes: dbClashes,
          },
          { status: 409 }
        );
      }
    }

    // ---- Atomic write: replace all rows for this class-section-year ----
    // transaction(), not sql.begin(): `sql` is lib/db.js's wrapper, not the
    // postgres.js instance, so it has no .begin — saving failed with
    // `begin is not a function` on every attempt.
    await transaction(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      await tx`
        DELETE FROM public.timetable
        WHERE tenant_id = ${tenantId}
          AND academic_year = ${year}
          AND class_id = ${classId}
          AND section = ${sectionStr}
      `;

      for (const s of normalizedSlots) {
        await tx`
          INSERT INTO public.timetable (
            tenant_id, academic_year, class_id, section,
            day_of_week, period_no, subject_name, teacher_id
          ) VALUES (
            ${tenantId}, ${year}, ${classId}, ${sectionStr},
            ${s.day_of_week}, ${s.period_no}, ${s.subject_name}, ${s.teacher_id}
          )
        `;
      }
    });

    return NextResponse.json({
      success: true,
      saved: normalizedSlots.length,
      academic_year: year,
      class_id: classId,
      section: sectionStr,
    });
  } catch (error) {
    console.error('Error saving timetable:', error);
    const scopedError = tenantErrorResponse(error);
    if (scopedError) {
      return NextResponse.json({ error: scopedError.message }, { status: scopedError.status });
    }
    // Unique key violation (day+period dup within class-section)
    if (error?.code === '23505' || /duplicate key/i.test(String(error?.message || ''))) {
      return NextResponse.json(
        { error: 'Duplicate slot detected for this class-section. Please reload and try again.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: 'Could not save timetable. Please try again.' },
      { status: 500 }
    );
  }
}

// ============================================================================
// Helpers
// ============================================================================

function formatTime(t) {
  if (!t) return null;
  const s = String(t);
  return s.length >= 5 ? s.slice(0, 5) : s;
}