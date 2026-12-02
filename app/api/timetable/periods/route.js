
import { NextResponse } from 'next/server';
import { sql, withTransaction } from '../../../../lib/db';
import { verifyAdminToken } from '../../../../lib/auth-verify';

const DEFAULT_SCHEDULE_TYPE = 'full';

function isValidTime(value) {
  return typeof value === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// CREATE PERIOD
export async function POST(request) {
  const auth = await verifyAdminToken(request);

  if (!auth) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();

    const academicYear = String(body.academic_year || '').trim();
    const periodLabel = String(body.period_label || '').trim();
    const startTime = String(body.start_time || '').trim();
    const endTime = String(body.end_time || '').trim();
    const scheduleType = String(
      body.schedule_type || DEFAULT_SCHEDULE_TYPE
    ).trim();

    if (!academicYear || academicYear.length > 9) {
      return NextResponse.json(
        { error: 'Valid academic_year is required' },
        { status: 400 }
      );
    }

    if (!periodLabel || periodLabel.length > 50) {
      return NextResponse.json(
        { error: 'Valid period_label is required (max 50 characters)' },
        { status: 400 }
      );
    }

    if (!['full'].includes(scheduleType)) {
      return NextResponse.json(
        { error: 'Invalid schedule_type' },
        { status: 400 }
      );
    }

    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      return NextResponse.json(
        { error: 'Time must be in HH:MM format' },
        { status: 400 }
      );
    }

    if (startTime >= endTime) {
      return NextResponse.json(
        { error: 'End time must be later than start time' },
        { status: 400 }
      );
    }

    const result = await withTransaction(async (tx) => {
      // Prevent duplicate active period labels.
      const duplicate = await tx`
        SELECT period_id
        FROM sgs_period_master
        WHERE academic_year = ${academicYear}
          AND schedule_type = ${scheduleType}
          AND LOWER(BTRIM(period_label)) = LOWER(${periodLabel})
          AND (record_status IS NULL OR record_status = 'Active')
        LIMIT 1
      `;

      if (duplicate.length > 0) {
        return {
          error: 'A period with this label already exists',
          status: 409,
        };
      }

      // Find the next period number.
      const numberRows = await tx`
        SELECT COALESCE(MAX(period_no), 0) + 1 AS next_period_no
        FROM sgs_period_master
        WHERE academic_year = ${academicYear}
          AND schedule_type = ${scheduleType}
      `;

      const periodNo = Number(numberRows[0].next_period_no);

      const inserted = await tx`
        INSERT INTO sgs_period_master (
          period_id,
          academic_year,
          schedule_type,
          period_no,
          period_label,
          start_time,
          end_time,
          is_teaching,
          record_status
        )
        VALUES (
          nextval('sgs_period_master_period_id_seq'),
          ${academicYear},
          ${scheduleType},
          ${periodNo},
          ${periodLabel},
          ${startTime},
          ${endTime},
          true,
          'Active'
        )
        RETURNING
          period_id,
          academic_year,
          schedule_type,
          period_no,
          period_label,
          start_time,
          end_time,
          is_teaching
      `;

      return {
        success: true,
        period: inserted[0],
      };
    });

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result, { status: 201 });

  } catch (error) {
    console.error('Create Period Error:', error);

    return NextResponse.json(
      { error: 'Could not create period' },
      { status: 500 }
    );
  }
}

// DELETE PERIOD
export async function DELETE(request) {
  const auth = await verifyAdminToken(request);

  if (!auth) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const periodId = Number(searchParams.get('period_id'));

    if (!Number.isInteger(periodId) || periodId <= 0) {
      return NextResponse.json(
        { error: 'Valid period_id is required' },
        { status: 400 }
      );
    }

    const result = await withTransaction(async (tx) => {
      const periodRows = await tx`
        SELECT
          period_id,
          academic_year,
          schedule_type,
          period_no
        FROM sgs_period_master
        WHERE period_id = ${periodId}
          AND (record_status IS NULL OR record_status = 'Active')
        FOR UPDATE
      `;

      if (periodRows.length === 0) {
        return {
          error: 'Period not found',
          status: 404,
        };
      }

      const period = periodRows[0];

      // Do not delete a period that is already used in a timetable.
      const timetableRows = await tx`
        SELECT timetable_id
        FROM sgs_timetable
        WHERE academic_year = ${period.academic_year}
          AND period_no = ${period.period_no}
          AND (record_status IS NULL OR record_status = 'Active')
        LIMIT 1
      `;

      if (timetableRows.length > 0) {
        return {
          error: 'This period is already used in a timetable. Remove its timetable assignments first.',
          status: 409,
        };
      }

      await tx`
        DELETE FROM sgs_period_master
        WHERE period_id = ${periodId}
      `;

      return {
        success: true,
        deleted_period_id: periodId,
      };
    });

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result);

  } catch (error) {
    console.error('Delete Period Error:', error);

    return NextResponse.json(
      { error: 'Could not delete period' },
      { status: 500 }
    );
  }
}
