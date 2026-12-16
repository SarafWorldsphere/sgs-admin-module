
import { NextResponse } from 'next/server';
import { sql, transaction } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

function checkAuth(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return {
      response: NextResponse.json(
        { error: auth.error },
        {
          status: auth.error === 'Insufficient permissions' ? 403 : 401,
        }
      ),
    };
  }

  return { user: auth.user };
}

// GET: Existing lookup + management records
export async function GET(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const classIdParam = searchParams.get('class_id');
    const view = searchParams.get('view');

    if (!classIdParam || !classIdParam.trim()) {
      return NextResponse.json(
        { error: 'class_id is required' },
        { status: 400 }
      );
    }

    const classId = Number(classIdParam);

    if (!Number.isSafeInteger(classId) || classId <= 0) {
      return NextResponse.json(
        { error: 'Invalid class_id' },
        { status: 400 }
      );
    }

    // Detailed records for Class Configuration management UI
    if (view === 'management') {
      const records = await sql`
        SELECT
          class_id,
          class_name,
          section_name,
          academic_year
        FROM public.class_master
        WHERE class_id = ${classId}
          AND tenant_id = ${auth.user.tenant_id}
          AND record_status = 'Active'
        ORDER BY class_id
      `;

      return NextResponse.json(records);
    }

    // Preserve existing section lookup behavior
    const rows = await sql`
      SELECT DISTINCT section
      FROM public.student_master
      WHERE class_id = ${classId}
        AND section IS NOT NULL
        AND section != ''
        AND record_status IN ('Active', 'Inactive')
      ORDER BY section
    `;

    const sections = rows.map((r) => r.section).filter(Boolean);

    if (sections.length > 0) {
      return NextResponse.json({ sections, source: 'students' });
    }

    const fallback = await sql`
      SELECT section_name
      FROM public.class_master
      WHERE class_id = ${classId}
        AND tenant_id = ${auth.user.tenant_id}
        AND record_status = 'Active'
      LIMIT 1
    `;

    const fallbackSection = fallback[0]?.section_name?.trim() || '';

    return NextResponse.json({
      sections: fallbackSection ? [fallbackSection] : [],
      source: fallbackSection ? 'class_master' : 'empty',
    });
  } catch (error) {
    console.error('Error fetching sections:', error);
    return NextResponse.json(
      { error: 'Failed to fetch sections' },
      { status: 500 }
    );
  }
}

// POST: Add a section to an existing class
export async function POST(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const classId = Number(body.class_id);
    const sectionName = String(body.section_name || '').trim();

    if (!Number.isSafeInteger(classId) || classId <= 0 || !sectionName) {
      return NextResponse.json(
        { error: 'Valid class_id and section_name are required' },
        { status: 400 }
      );
    }

    const result = await transaction(async (tx) => {
      const parentRows = await tx`
        SELECT class_name, academic_year
        FROM public.class_master
        WHERE class_id = ${classId}
          AND tenant_id = ${auth.user.tenant_id}
          AND record_status = 'Active'
        LIMIT 1
      `;

      if (parentRows.length === 0) {
        return null;
      }

      const parent = parentRows[0];

      const duplicate = await tx`
        SELECT class_id
        FROM public.class_master
        WHERE tenant_id = ${auth.user.tenant_id}
          AND LOWER(TRIM(class_name)) = LOWER(${String(parent.class_name).trim()})
          AND LOWER(TRIM(section_name)) = LOWER(${sectionName})
          AND COALESCE(academic_year, '') = COALESCE(${parent.academic_year}, '')
          AND record_status = 'Active'
        LIMIT 1
      `;

      if (duplicate.length > 0) {
        return { duplicate: true };
      }

      const inserted = await tx`
        INSERT INTO public.class_master (
          tenant_id,
          class_name,
          section_name,
          academic_year,
          created_datetime,
          modified_datetime,
          record_status,
          version_no
        )
        VALUES (
          ${auth.user.tenant_id},
          ${parent.class_name},
          ${sectionName},
          ${parent.academic_year},
          NOW(),
          NOW(),
          'Active',
          1
        )
        RETURNING class_id, class_name, section_name, academic_year
      `;

      return { section: inserted[0] };
    });

    if (!result) {
      return NextResponse.json(
        { error: 'Class not found' },
        { status: 404 }
      );
    }

    if (result.duplicate) {
      return NextResponse.json(
        { error: 'This section already exists for this class and academic year' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { message: 'Section added successfully', section: result.section },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error adding section:', error);
    return NextResponse.json(
      { error: 'Failed to add section' },
      { status: 500 }
    );
  }
}

// PUT: Rename a section row
export async function PUT(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const classId = Number(body.class_id);
    const sectionName = String(body.section_name || '').trim();

    if (!Number.isSafeInteger(classId) || classId <= 0 || !sectionName) {
      return NextResponse.json(
        { error: 'Valid class_id and section_name are required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      UPDATE public.class_master
      SET
        section_name = ${sectionName},
        modified_datetime = NOW(),
        version_no = COALESCE(version_no, 0) + 1
      WHERE class_id = ${classId}
        AND tenant_id = ${auth.user.tenant_id}
        AND record_status = 'Active'
      RETURNING class_id, class_name, section_name, academic_year
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'Section not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: 'Section updated successfully',
      section: rows[0],
    });
  } catch (error) {
    console.error('Error updating section:', error);
    return NextResponse.json(
      { error: 'Failed to update section' },
      { status: 500 }
    );
  }
}

// DELETE: Deactivate a section row
export async function DELETE(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const classId = Number(searchParams.get('class_id'));

    if (!Number.isSafeInteger(classId) || classId <= 0) {
      return NextResponse.json(
        { error: 'Valid class_id is required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      UPDATE public.class_master
      SET
        record_status = 'Inactive',
        modified_datetime = NOW(),
        version_no = COALESCE(version_no, 0) + 1
      WHERE class_id = ${classId}
        AND tenant_id = ${auth.user.tenant_id}
        AND record_status = 'Active'
      RETURNING class_id
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'Section not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: 'Section deactivated successfully',
      class_id: rows[0].class_id,
    });
  } catch (error) {
    console.error('Error deleting section:', error);
    return NextResponse.json(
      { error: 'Failed to delete section' },
      { status: 500 }
    );
  }
}
