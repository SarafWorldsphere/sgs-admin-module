
import { NextResponse } from 'next/server';
import { sql, withTransaction } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// Resolve Academic Year from the selected Class and Section.
async function getAcademicYear(classId, section, db = sql) {
  const rows = await db`
  SELECT DISTINCT BTRIM(academic_year) AS academic_year
  FROM sgs_class_master
  WHERE class_id = ${classId}
    AND EXISTS (
      SELECT 1
      FROM unnest(string_to_array(COALESCE(section_name, ''), ',')) AS section_item(value)
      WHERE UPPER(BTRIM(section_item.value)) = UPPER(${section})
    )
    AND (record_status IS NULL OR record_status = 'Active')
    AND academic_year IS NOT NULL
    AND BTRIM(academic_year) <> ''
`;

  if (rows.length === 0) {
    return { error: 'Class/Section not found or Academic Year is missing', status: 404 };
  }

  if (rows.length > 1) {
    return { error: 'Multiple Academic Years found for this Class/Section', status: 409 };
  }

  return { academicYear: rows[0].academic_year };
}

// GET: Load timetable for selected Class and Section.
export async function GET(request) {
  if (!verifyAdminToken(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);

    const classId = Number(searchParams.get('class_id'));
    const section = searchParams.get('section')?.trim();

    if (!Number.isInteger(classId) || classId <= 0 || !section) {
      return NextResponse.json(
        { error: 'Valid class_id and section are required' },
        { status: 400 }
      );
    }

    const yearResult = await getAcademicYear(classId, section);

    if (yearResult.error) {
      return NextResponse.json(
        { error: yearResult.error },
        { status: yearResult.status }
      );
    }

    const academicYear = yearResult.academicYear;

  const periodRows = await sql`
  SELECT
    period_id,
    period_no,
    period_label,
    start_time,
    end_time,
    is_teaching
  FROM sgs_period_master
  WHERE BTRIM(academic_year) = ${academicYear}
    AND schedule_type = 'full'
    AND (record_status IS NULL OR record_status = 'Active')
  ORDER BY period_no
`;

// Validate Academic Year and available periods
let periodValidation = null;

if (periodRows.length === 0) {

  const configuredYears = await sql`
    SELECT DISTINCT BTRIM(academic_year) AS academic_year
    FROM sgs_period_master
    WHERE schedule_type = 'full'
      AND (record_status IS NULL OR record_status = 'Active')
      AND academic_year IS NOT NULL
      AND BTRIM(academic_year) <> ''
    ORDER BY BTRIM(academic_year)
  `;

  const otherYears = configuredYears
    .map((row) => row.academic_year)
    .filter((year) => year !== academicYear);

  if (otherYears.length > 0) {
    periodValidation = {
      type: 'ACADEMIC_YEAR_MISMATCH',
      message: `The selected class belongs to Academic Year ${academicYear}, but timetable periods are configured for ${otherYears.join(', ')}. Please verify the Academic Year configuration.`
    };
  } else {
    periodValidation = {
      type: 'NO_PERIODS_CONFIGURED',
      message: `No timetable periods are configured for Academic Year ${academicYear}. Please configure periods first.`
    };
  }
}

    // Fetch timetable slots and teacher names together.
    const slotRows = await sql`
      SELECT
        t.day_of_week,
        t.period_no,
        t.subject_name,
        t.teacher_id,
        t.activity_type,
        tm.full_name AS teacher_name
      FROM sgs_timetable t
      LEFT JOIN sgs_teacher_master tm
        ON tm.teacher_id = t.teacher_id
      WHERE t.academic_year = ${academicYear}
        AND t.class_id = ${classId}
        AND t.section = ${section}
        AND (t.record_status IS NULL OR t.record_status = 'Active')
      ORDER BY t.day_of_week, t.period_no
    `;

    const byDay = new Map();

    for (const row of slotRows) {
      if (!byDay.has(row.day_of_week)) {
        byDay.set(row.day_of_week, []);
      }

      byDay.get(row.day_of_week).push({
        period_no: row.period_no,
        subject_name: row.subject_name,
        activity_type: row.activity_type,
        teacher_id: row.teacher_id,
        teacher_name: row.teacher_name || null,
      });
    }

    // Database constraint allows day_of_week values from 1 to 6.
    const dayNames = {
      1: 'Monday',
      2: 'Tuesday',
      3: 'Wednesday',
      4: 'Thursday',
      5: 'Friday',
      6: 'Saturday',
    };

    const days = [1, 2, 3, 4, 5, 6].map((day) => ({
      day_of_week: day,
      day_name: dayNames[day],
      slots: byDay.get(day) || [],
    }));

    return NextResponse.json({
      academic_year: academicYear,
      class_id: classId,
      section,
      schedule_type: 'full',
      period_validation: periodValidation,
      periods: periodRows.map((period) => ({
        period_id: period.period_id,
        period_no: period.period_no,
        label: period.period_label,
        start_time: period.start_time
          ? String(period.start_time).slice(0, 5)
          : null,
        end_time: period.end_time
          ? String(period.end_time).slice(0, 5)
          : null,
        is_teaching: period.is_teaching === true,
      })),
      days,
    });

  } catch (error) {
    console.error('Timetable GET Error:', error);

    return NextResponse.json(
      { error: 'Could not load timetable.' },
      { status: 500 }
    );
  }
}

// PUT: Validate and save the complete timetable for a Class and Section.
export async function PUT(request) {
  if (!verifyAdminToken(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();

    const classId = Number(body.class_id);
    const section = String(body.section || '').trim();
    const slots = body.slots;

    if (!Number.isInteger(classId) || classId <= 0 || !section) {
      return NextResponse.json(
        { error: 'Valid class_id and section are required' },
        { status: 400 }
      );
    }

    if (!Array.isArray(slots)) {
      return NextResponse.json(
        { error: 'slots array is required' },
        { status: 400 }
      );
    }

    // Resolve Academic Year from database, not from frontend input.
    const yearResult = await getAcademicYear(classId, section);

    if (yearResult.error) {
      return NextResponse.json(
        { error: yearResult.error },
        { status: yearResult.status }
      );
    }

    const academicYear = yearResult.academicYear;

    // Normalize and validate incoming slots.
    const normalizedSlots = [];
    const slotKeys = new Set();

    for (let index = 0; index < slots.length; index++) {
      const slot = slots[index];

      const day = Number(slot.day_of_week);
      const period = Number(slot.period_no);
      const subject = String(slot.subject_name || '').trim();
      const teacherId = String(slot.teacher_id || '').trim();
      const activityType = slot.activity_type
        ? String(slot.activity_type).trim()
        : null;

      if (!Number.isInteger(day) || day < 1 || day > 6) {
        return NextResponse.json(
          { error: `Invalid day_of_week in slot ${index + 1}` },
          { status: 400 }
        );
      }

      if (!Number.isInteger(period) || period < 0) {
        return NextResponse.json(
          { error: `Invalid period_no in slot ${index + 1}` },
          { status: 400 }
        );
      }

      if (!subject || !teacherId) {
        return NextResponse.json(
          {
            error: `Subject and Teacher are required in slot ${index + 1}`,
          },
          { status: 400 }
        );
      }

      const key = `${day}-${period}`;

      if (slotKeys.has(key)) {
        return NextResponse.json(
          {
            error: `Duplicate timetable slot: Day ${day}, Period ${period}`,
          },
          { status: 400 }
        );
      }

      slotKeys.add(key);

      normalizedSlots.push({
        day_of_week: day,
        period_no: period,
        subject_name: subject,
        teacher_id: teacherId,
        activity_type: activityType,
      });
    }

    // All validations and writes happen in one tenant-aware transaction.
    const result = await withTransaction(async (tx) => {
      // 1. Confirm that all requested periods exist for this Academic Year.
      const periodRows = await tx`
        SELECT period_no
        FROM sgs_period_master
        WHERE academic_year = ${academicYear}
          AND schedule_type = 'full'
          AND (record_status IS NULL OR record_status = 'Active')
      `;

      const validPeriods = new Set(
        periodRows.map((row) => Number(row.period_no))
      );

      for (const slot of normalizedSlots) {
        if (!validPeriods.has(slot.period_no)) {
          return {
            error: `Period ${slot.period_no} does not exist for Academic Year ${academicYear}`,
            status: 400,
          };
        }
      }

      // 2. Validate teacher-subject assignment.
      // Activities are exempt from subject mapping, but still require
      // a teacher_id because the timetable schema declares it NOT NULL.
      for (const slot of normalizedSlots) {
        if (slot.activity_type) {
          continue;
        }

        const assignment = await tx`
          SELECT map_id
          FROM sgs_teacher_class_map
          WHERE teacher_id = ${slot.teacher_id}
            AND class_id = ${classId}
            AND section = ${section}
            AND subject_name = ${slot.subject_name}
            AND (record_status IS NULL OR record_status = 'Active')
          LIMIT 1
        `;

        if (assignment.length === 0) {
          return {
            error: `Teacher ${slot.teacher_id} is not assigned to ${slot.subject_name} for this Class/Section`,
            status: 400,
          };
        }
      }

      // 3. Check teacher clashes against other classes/sections.
      // Same class/section is excluded because its old timetable
      // will be replaced by this request.
      const conflicts = [];

      for (const slot of normalizedSlots) {
        const isMpt = String(slot.subject_name || "").trim().toUpperCase() === "MPT";
        if (isMpt || slot.activity_type || String(slot.teacher_id).toUpperCase() === "ACTIVITY") {
          continue;
        }

        const clashRows = await tx`
          SELECT
            t.class_id,
            t.section,
            t.day_of_week,
            t.period_no,
            t.subject_name
          FROM sgs_timetable t
          WHERE t.academic_year = ${academicYear}
            AND t.teacher_id = ${slot.teacher_id}
            AND UPPER(BTRIM(COALESCE(t.subject_name, ''))) <> 'MPT'
            AND t.day_of_week = ${slot.day_of_week}
            AND t.period_no = ${slot.period_no}
           AND NOT (
  t.class_id = ${classId}
  AND t.section = ${section}
)
            AND (t.record_status IS NULL OR t.record_status = 'Active')
          LIMIT 1
        `;

        if (clashRows.length > 0) {
          const clash = clashRows[0];

          conflicts.push({
            teacher_id: slot.teacher_id,
            day_of_week: slot.day_of_week,
            period_no: slot.period_no,
            conflicting_class_id: clash.class_id,
            conflicting_section: clash.section,
            message: `Teacher ${slot.teacher_id} is already assigned to another class on Day ${slot.day_of_week}, Period ${slot.period_no}`,
          });
        }
      }

      // Reject the entire request if any teacher clash is found.
      if (conflicts.length > 0) {
        return {
          error: 'Teacher timetable conflicts found. No changes were saved.',
          status: 409,
          conflicts,
        };
      }

      // 4. Delete existing timetable rows for this Class/Section.
      await tx`
        DELETE FROM sgs_timetable
        WHERE academic_year = ${academicYear}
          AND class_id = ${classId}
          AND section = ${section}
      `;

      // 5. Insert the complete new timetable.
      for (const slot of normalizedSlots) {
        await tx`
          INSERT INTO sgs_timetable (
            academic_year,
            class_id,
            section,
            day_of_week,
            period_no,
            subject_name,
            teacher_id,
            activity_type,
            record_status
          )
          VALUES (
            ${academicYear},
            ${classId},
            ${section},
            ${slot.day_of_week},
            ${slot.period_no},
            ${slot.subject_name},
            ${slot.teacher_id},
            ${slot.activity_type},
            'Active'
          )
        `;
      }

      return {
        success: true,
        saved: normalizedSlots.length,
      };
    });

    if (result.error) {
      return NextResponse.json(
        {
          error: result.error,
          conflicts: result.conflicts || [],
        },
        { status: result.status || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      academic_year: academicYear,
      class_id: classId,
      section,
      saved: result.saved,
    });

  } catch (error) {
    console.error('Timetable PUT Error:', error);

    return NextResponse.json(
      { error: 'Could not save timetable. No partial changes were committed.' },
      { status: 500 }
    );
  }
}
