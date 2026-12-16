import { NextResponse } from 'next/server';
import { verifyAdminToken } from '../../../lib/auth-verify';
import { sql } from '../../../lib/db';

/**
 * Classes and their subjects, with ids, for this school.
 *
 * The syllabus plan screen needs a (class_id, subject_id) pair, and neither
 * existing endpoint can give it one: /api/classes groups rows by class_name
 * into a class_ids array, and /api/subjects returns DISTINCT subject_name
 * with no id at all. Rather than change the shape of either — both have
 * callers — this is a small read of its own.
 *
 * Tenant scoping comes from lib/db.js, so this only ever returns the school
 * the request's Host resolves to.
 */
export async function GET(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json(
      { error: auth.error },
      {
        status: auth.error === 'Insufficient permissions' ? 403 : 401,
      }
    );
  }

  try {
    // section_name, not section. And unlike timetable/period_master, these
    // two tables do carry record_status, so the soft-delete filter belongs
    // here — the schema is not uniform about it.
    const rows = await sql`
      SELECT c.class_id, c.class_name, c.section_name,
             s.subject_id, s.subject_name
      FROM class_master c
      JOIN subject_master s ON s.class_id = c.class_id
      WHERE s.subject_name IS NOT NULL AND btrim(s.subject_name) <> ''
        AND (c.record_status IS NULL OR c.record_status = 'Active')
        AND (s.record_status IS NULL OR s.record_status = 'Active')
      ORDER BY c.class_name, c.section_name, s.subject_name
    `;

    // One entry per class, subjects nested — the screen cascades class then
    // subject, and sending it flat would make it rebuild this on every render.
    const byClass = new Map();
    for (const r of rows) {
      if (!byClass.has(r.class_id)) {
        byClass.set(r.class_id, {
          class_id: r.class_id,
          class_name: r.class_name,
          section_name: r.section_name,
          label: [r.class_name, r.section_name].filter(Boolean).join(' - '),
          subjects: [],
        });
      }
      byClass.get(r.class_id).subjects.push({
        subject_id: r.subject_id,
        subject_name: r.subject_name,
      });
    }

    return NextResponse.json({ classes: Array.from(byClass.values()) });
  } catch (error) {
    console.error('Error loading syllabus scope:', error);
    return NextResponse.json(
      { error: 'Could not load classes and subjects. Please try again.' },
      { status: 500 }
    );
  }
}
