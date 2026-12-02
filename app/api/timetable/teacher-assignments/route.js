
import { NextResponse } from 'next/server';
import { sql } from '../../../../lib/db';
import { verifyAdminToken } from '../../../../lib/auth-verify';

export async function GET(request) {
  const auth = await verifyAdminToken(request);

  if (!auth) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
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

    const assignments = await sql`
      SELECT
        m.map_id,
        m.teacher_id,
        t.full_name AS teacher_name,
        m.class_id,
        m.section,
        m.subject_name,
        m.is_class_teacher
      FROM sgs_teacher_class_map m
      LEFT JOIN sgs_teacher_master t
        ON t.teacher_id = m.teacher_id
      WHERE m.class_id = ${classId}
        AND m.section = ${section}
        AND (m.record_status IS NULL OR m.record_status = 'Active')
      ORDER BY
        m.subject_name,
        t.full_name,
        m.teacher_id
    `;

    return NextResponse.json({
      class_id: classId,
      section,
      assignments: assignments.map((row) => ({
        map_id: row.map_id,
        teacher_id: row.teacher_id,
        teacher_name: row.teacher_name || 'Unknown Teacher',
        class_id: row.class_id,
        section: row.section,
        subject_name: row.subject_name,
        is_class_teacher: row.is_class_teacher === true,
      })),
    });

  } catch (error) {
    console.error('Teacher Assignments GET Error:', error);

    return NextResponse.json(
      { error: 'Could not load teacher assignments' },
      { status: 500 }
    );
  }
}
