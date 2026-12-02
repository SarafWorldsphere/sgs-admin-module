
import { NextResponse } from 'next/server';
import { sql } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// GET /api/sections?class_id=18
// Fetch sections from sgs_class_master for the selected class.
export async function GET(request) {
  try {
    const admin = await verifyAdminToken(request);

    if (!admin) {
      return NextResponse.json(
        { error: 'Unauthorized: Invalid or missing token' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const classIdParam = searchParams.get('class_id');

    if (!classIdParam || !classIdParam.trim()) {
      return NextResponse.json(
        { error: 'class_id is required' },
        { status: 400 }
      );
    }

    const classId = parseInt(classIdParam, 10);

    if (isNaN(classId)) {
      return NextResponse.json(
        { error: 'Invalid class_id' },
        { status: 400 }
      );
    }

    // Fetch section_name for the selected class
    const rows = await sql`
      SELECT section_name
      FROM sgs_class_master
      WHERE class_id = ${classId}
        AND record_status = 'Active'
      LIMIT 1
    `;

    const sectionValue = rows[0]?.section_name || '';

    // Split comma-separated values: A,B,C -> ['A', 'B', 'C']
    const sections = sectionValue
      .split(',')
      .map((section) => section.trim())
      .filter(Boolean);

    return NextResponse.json({
      sections,
      source: 'class_master',
    });

  } catch (error) {
    console.error('Error fetching sections:', error);

    return NextResponse.json(
      { sections: [], source: 'error' },
      { status: 500 }
    );
  }
}
