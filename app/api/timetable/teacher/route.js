import { NextResponse } from 'next/server';
import { sql } from '../../../../lib/db';
import {
  getAuthenticatedTenantId,
  requireTenantColumn,
  tenantErrorResponse,
} from '../../../../lib/timetable-tenant';

const DEFAULT_ACADEMIC_YEAR = '2026-27';

export async function GET(request) {
  try {
    const auth = await getAuthenticatedTenantId(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { tenantId } = auth;
    await Promise.all([
      requireTenantColumn('timetable'),
      requireTenantColumn('period_master'),
      requireTenantColumn('teacher_master'),
      requireTenantColumn('class_master'),
    ]);

    const { searchParams } = new URL(request.url);
    const requestedTeacherId = String(searchParams.get('teacher_id') || '').trim();
    const academicYear = String(searchParams.get('academic_year') || DEFAULT_ACADEMIC_YEAR).trim();
    if (!requestedTeacherId) {
      return NextResponse.json({ error: 'teacher_id is required.' }, { status: 400 });
    }

    const teachers = await sql`
      SELECT teacher_id::text AS teacher_id, teacher_code
      FROM public.teacher_master
      WHERE tenant_id = ${tenantId}
        AND (teacher_id::text = ${requestedTeacherId} OR teacher_code = ${requestedTeacherId})
        AND is_active = true
      LIMIT 1
    `;
    if (teachers.length === 0) {
      return NextResponse.json({ error: 'The selected teacher was not found or is inactive.' }, { status: 404 });
    }

    const teacher = teachers[0];
    const teacherIds = [teacher.teacher_id, teacher.teacher_code].filter(Boolean);
    const [periods, slots] = await Promise.all([
      sql`
        SELECT period_id, period_no, period_label, start_time, end_time, is_teaching
        FROM public.period_master
        WHERE tenant_id = ${tenantId}
          AND academic_year = ${academicYear}
          AND schedule_type = 'full'
        ORDER BY period_no
      `,
      sql`
        SELECT t.day_of_week, t.period_no, t.class_id, t.section, t.subject_name,
          t.teacher_id, c.class_name
        FROM public.timetable t
        LEFT JOIN public.class_master c
          ON c.class_id = t.class_id
          AND c.tenant_id = ${tenantId}
        WHERE t.tenant_id = ${tenantId}
          AND t.academic_year = ${academicYear}
          AND t.teacher_id = ANY(${teacherIds})
        ORDER BY t.day_of_week, t.period_no
      `,
    ]);

    return NextResponse.json({
      academic_year: academicYear,
      teacher_id: teacher.teacher_id,
      periods: periods.map((period) => ({
        period_id: period.period_id,
        period_no: period.period_no,
        label: period.period_label,
        start_time: String(period.start_time || '').slice(0, 5),
        end_time: String(period.end_time || '').slice(0, 5),
        is_teaching: period.is_teaching === true,
      })),
      slots,
    });
  } catch (error) {
    console.error('Fetch teacher timetable failed:', error);
    const scopedError = tenantErrorResponse(error);
    return NextResponse.json(
      { error: scopedError?.message || 'Could not load this teacher timetable. Please try again.' },
      { status: scopedError?.status || 500 }
    );
  }
}
