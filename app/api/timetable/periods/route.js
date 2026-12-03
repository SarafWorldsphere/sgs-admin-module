import { NextResponse } from 'next/server';
import { sql, transaction } from '../../../../lib/db';
import {
  getAuthenticatedTenantId,
  requireTenantColumn,
  tenantErrorResponse,
} from '../../../../lib/timetable-tenant';

const DEFAULT_SCHEDULE_TYPE = 'full';

function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export async function POST(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { tenantId } = auth;
    await requireTenantColumn('period_master');

    const body = await request.json();
    const academicYear = String(body?.academic_year || '').trim();
    const periodLabel = String(body?.period_label || body?.label || '').trim();
    const startTime = String(body?.start_time || '').trim();
    const endTime = String(body?.end_time || '').trim();
    const scheduleType = String(body?.schedule_type || DEFAULT_SCHEDULE_TYPE).trim();

    if (!/^\d{4}-\d{2}$/.test(academicYear)) {
      return NextResponse.json({ error: 'A valid academic_year is required (YYYY-YY).' }, { status: 400 });
    }
    if (!periodLabel || periodLabel.length > 50) {
      return NextResponse.json({ error: 'A period label of 1–50 characters is required.' }, { status: 400 });
    }
    if (scheduleType !== DEFAULT_SCHEDULE_TYPE) {
      return NextResponse.json({ error: 'Only the full-day schedule is supported.' }, { status: 400 });
    }
    if (!isValidTime(startTime) || !isValidTime(endTime) || startTime >= endTime) {
      return NextResponse.json({ error: 'Enter valid times and ensure the end time is later than the start time.' }, { status: 400 });
    }

    const result = await transaction(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      const duplicate = await tx`
        SELECT period_id
        FROM public.period_master
        WHERE tenant_id = ${tenantId}
          AND academic_year = ${academicYear}
          AND schedule_type = ${scheduleType}
          AND lower(trim(period_label)) = lower(${periodLabel})
        LIMIT 1
      `;
      if (duplicate.length > 0) {
        return { error: 'A period with this label already exists for the academic year.', status: 409 };
      }

      const numberRows = await tx`
        SELECT COALESCE(MAX(period_no), 0) + 1 AS next_period_no
        FROM public.period_master
        WHERE tenant_id = ${tenantId}
          AND academic_year = ${academicYear}
          AND schedule_type = ${scheduleType}
      `;
      const inserted = await tx`
        INSERT INTO public.period_master (
          tenant_id, academic_year, schedule_type, period_no,
          period_label, start_time, end_time, is_teaching
        ) VALUES (
          ${tenantId}, ${academicYear}, ${scheduleType}, ${Number(numberRows[0].next_period_no)},
          ${periodLabel}, ${startTime}, ${endTime}, true
        )
        RETURNING period_id, academic_year, schedule_type, period_no,
          period_label, start_time, end_time, is_teaching
      `;
      return { period: inserted[0] };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true, period: result.period }, { status: 201 });
  } catch (error) {
    console.error('Create timetable period failed:', error);
    const scopedError = tenantErrorResponse(error);
    return NextResponse.json(
      { error: scopedError?.message || 'Could not create the period. Please try again.' },
      { status: scopedError?.status || 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { tenantId } = auth;
    await Promise.all([
      requireTenantColumn('period_master'),
      requireTenantColumn('timetable'),
    ]);

    const { searchParams } = new URL(request.url);
    const periodId = Number(searchParams.get('period_id'));
    if (!Number.isInteger(periodId) || periodId <= 0) {
      return NextResponse.json({ error: 'A valid period_id is required.' }, { status: 400 });
    }

    const result = await transaction(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      const periodRows = await tx`
        SELECT period_id, academic_year, schedule_type, period_no
        FROM public.period_master
        WHERE tenant_id = ${tenantId}
          AND period_id = ${periodId}
        FOR UPDATE
      `;
      if (periodRows.length === 0) return { error: 'Period not found for this school.', status: 404 };

      const period = periodRows[0];
      const timetableRows = await tx`
        SELECT 1
        FROM public.timetable
        WHERE tenant_id = ${tenantId}
          AND academic_year = ${period.academic_year}
          AND period_no = ${period.period_no}
        LIMIT 1
      `;
      if (timetableRows.length > 0) {
        return {
          error: 'This period is used by a timetable. Remove its scheduled slots before deleting the period.',
          status: 409,
        };
      }

      await tx`
        DELETE FROM public.period_master
        WHERE tenant_id = ${tenantId}
          AND period_id = ${periodId}
      `;
      return { deleted_period_id: periodId };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true, deleted_period_id: result.deleted_period_id });
  } catch (error) {
    console.error('Delete timetable period failed:', error);
    const scopedError = tenantErrorResponse(error);
    return NextResponse.json(
      { error: scopedError?.message || 'Could not delete the period. Please try again.' },
      { status: scopedError?.status || 500 }
    );
  }
}
