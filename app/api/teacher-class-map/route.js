import { NextResponse } from 'next/server';
import { sql } from '../../../lib/db';

// GET /api/teacher-class-map?teacher_id=T001
// Returns the teacher's class map rows (Active only).
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const teacherId = (searchParams.get('teacher_id') || '').trim();

    if (!teacherId) {
      return NextResponse.json({ error: 'teacher_id is required' }, { status: 400 });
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
      FROM teacher_class_subject_map
      WHERE teacher_id = ${teacherId}
        AND (is_active IS NULL OR is_active)
      ORDER BY class_id, section, subject_name
    `;

    return NextResponse.json(Array.isArray(rows) ? rows : []);
  } catch (error) {
    console.error('Error fetching teacher class map:', error);
    // 500, not an empty 200. "No classes" and "the query broke" are different
    // answers and the caller cannot tell them apart from [].
    return NextResponse.json(
      { error: 'Could not load the teacher class map. Please try again.' },
      { status: 500 }
    );
  }
}