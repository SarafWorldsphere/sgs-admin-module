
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

// GET: Existing grouped response + management list
export async function GET(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const view = searchParams.get('view');

    const rows = await sql`
      SELECT
        class_id,
        class_name,
        section_name,
        academic_year
      FROM public.class_master
      WHERE tenant_id = ${auth.user.tenant_id}
        AND record_status = 'Active'
      ORDER BY class_id
    `;

    // Detailed rows for Class Configuration management UI
    if (view === 'management') {
      return NextResponse.json(rows);
    }

    // Preserve existing grouped response for current Admin pages
    const byClassName = new Map();

    for (const r of rows) {
      const name = (r.class_name || '').trim();
      if (!name) continue;

      const section = (r.section_name || '').trim();

      if (!byClassName.has(name)) {
        byClassName.set(name, {
          class_name: name,
          class_ids: [],
          sections: new Set(),
        });
      }

      const entry = byClassName.get(name);
      entry.class_ids.push(r.class_id);

      if (section) entry.sections.add(section);
    }

    const classes = Array.from(byClassName.values())
      .map((c) => ({
        class_name: c.class_name,
        class_ids: c.class_ids,
        class_id: c.class_ids[0],
        sections: Array.from(c.sections).sort(),
      }))
      .sort((a, b) => {
        const na = parseInt(a.class_name, 10);
        const nb = parseInt(b.class_name, 10);

        if (!isNaN(na) && !isNaN(nb)) return na - nb;
        return a.class_name.localeCompare(b.class_name);
      });

    return NextResponse.json(classes);
  } catch (error) {
    console.error('Error fetching classes:', error);
    return NextResponse.json(
      { error: 'Failed to fetch classes' },
      { status: 500 }
    );
  }
}

// POST: Create a class with its first section
export async function POST(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();

    const className = String(body.class_name || '').trim();
    const sectionName = String(body.section_name || '').trim();
    const academicYear = String(body.academic_year || '').trim();

    if (!className || !sectionName) {
      return NextResponse.json(
        { error: 'class_name and section_name are required' },
        { status: 400 }
      );
    }

    const result = await transaction(async (tx) => {
      const rows = await tx`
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
          ${className},
          ${sectionName},
          ${academicYear || null},
          NOW(),
          NOW(),
          'Active',
          1
        )
        RETURNING class_id, class_name, section_name, academic_year
      `;

      return rows[0];
    });

    return NextResponse.json(
      { message: 'Class created successfully', class: result },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating class:', error);
    return NextResponse.json(
      { error: 'Failed to create class' },
      { status: 500 }
    );
  }
}

// PUT: Update one class/section row using class_id
export async function PUT(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const classId = Number(body.class_id);

    if (!Number.isSafeInteger(classId) || classId <= 0) {
      return NextResponse.json(
        { error: 'Valid class_id is required' },
        { status: 400 }
      );
    }

    const className = String(body.class_name || '').trim();
    const sectionName = String(body.section_name || '').trim();
    const academicYear = String(body.academic_year || '').trim();

    if (!className || !sectionName) {
      return NextResponse.json(
        { error: 'class_name and section_name are required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      UPDATE public.class_master
      SET
        class_name = ${className},
        section_name = ${sectionName},
        academic_year = ${academicYear || null},
        modified_datetime = NOW(),
        version_no = COALESCE(version_no, 0) + 1
      WHERE class_id = ${classId}
        AND tenant_id = ${auth.user.tenant_id}
        AND record_status = 'Active'
      RETURNING class_id, class_name, section_name, academic_year
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'Class/Section not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: 'Class/Section updated successfully',
      class: rows[0],
    });
  } catch (error) {
    console.error('Error updating class:', error);
    return NextResponse.json(
      { error: 'Failed to update class' },
      { status: 500 }
    );
  }
}

// DELETE: Soft delete one class/section row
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
        { error: 'Class/Section not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: 'Class/Section deactivated successfully',
      class_id: rows[0].class_id,
    });
  } catch (error) {
    console.error('Error deleting class:', error);
    return NextResponse.json(
      { error: 'Failed to delete class' },
      { status: 500 }
    );
  }
}
