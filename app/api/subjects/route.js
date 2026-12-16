
import { NextResponse } from 'next/server';
import { verifyAdminToken } from '../../../lib/auth-verify';
import { sql, transaction } from '../../../lib/db';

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

// GET: Existing subjects lookup + management records
export async function GET(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const classIdParam = searchParams.get('class_id');
    const view = searchParams.get('view');

    let classId = null;

    if (classIdParam) {
      classId = Number(classIdParam);

      if (!Number.isSafeInteger(classId) || classId <= 0) {
        return NextResponse.json(
          { error: 'Invalid class_id' },
          { status: 400 }
        );
      }
    }

    // Detailed records for Class Configuration management UI
    if (view === 'management') {
      let records;

      if (classId !== null) {
        records = await sql`
          SELECT
            subject_id,
            class_id,
            subject_name,
            subject_code
          FROM public.subject_master
          WHERE tenant_id = ${auth.user.tenant_id}
            AND class_id = ${classId}
            AND (record_status IS NULL OR record_status = 'Active')
          ORDER BY subject_name
        `;
      } else {
        records = await sql`
          SELECT
            subject_id,
            class_id,
            subject_name,
            subject_code
          FROM public.subject_master
          WHERE tenant_id = ${auth.user.tenant_id}
            AND (record_status IS NULL OR record_status = 'Active')
          ORDER BY class_id, subject_name
        `;
      }

      return NextResponse.json(records);
    }

    // Preserve existing GET response format
    let rows;

    if (classId !== null) {
      rows = await sql`
        SELECT DISTINCT subject_name
        FROM public.subject_master
        WHERE tenant_id = ${auth.user.tenant_id}
          AND class_id = ${classId}
          AND (record_status IS NULL OR record_status = 'Active')
          AND subject_name IS NOT NULL
          AND subject_name != ''
        ORDER BY subject_name
      `;
    } else {
      rows = await sql`
        SELECT DISTINCT subject_name
        FROM public.subject_master
        WHERE tenant_id = ${auth.user.tenant_id}
          AND (record_status IS NULL OR record_status = 'Active')
          AND subject_name IS NOT NULL
          AND subject_name != ''
        ORDER BY subject_name
      `;
    }

    return NextResponse.json(Array.isArray(rows) ? rows : []);
  } catch (error) {
    console.error('Error fetching subjects:', error);
    return NextResponse.json(
      { error: 'Failed to fetch subjects' },
      { status: 500 }
    );
  }
}

// POST: Add subject
export async function POST(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();

    const classId = Number(body.class_id);
    const subjectName = String(body.subject_name || '').trim();
    const subjectCode = String(body.subject_code || '').trim();

    if (
      !Number.isSafeInteger(classId) ||
      classId <= 0 ||
      !subjectName
    ) {
      return NextResponse.json(
        { error: 'Valid class_id and subject_name are required' },
        { status: 400 }
      );
    }

    const result = await transaction(async (tx) => {
      const classRows = await tx`
        SELECT class_id
        FROM public.class_master
        WHERE class_id = ${classId}
          AND tenant_id = ${auth.user.tenant_id}
          AND record_status = 'Active'
        LIMIT 1
      `;

      if (classRows.length === 0) return { notFound: true };

      const duplicate = await tx`
        SELECT subject_id
        FROM public.subject_master
        WHERE tenant_id = ${auth.user.tenant_id}
          AND class_id = ${classId}
          AND LOWER(TRIM(subject_name)) = LOWER(${subjectName})
          AND (record_status IS NULL OR record_status = 'Active')
        LIMIT 1
      `;

      if (duplicate.length > 0) return { duplicate: true };

      const inserted = await tx`
        INSERT INTO public.subject_master (
          tenant_id,
          class_id,
          subject_name,
          subject_code,
          created_datetime,
          modified_datetime,
          record_status,
          version_no
        )
        VALUES (
          ${auth.user.tenant_id},
          ${classId},
          ${subjectName},
          ${subjectCode || null},
          NOW(),
          NOW(),
          'Active',
          1
        )
        RETURNING
          subject_id,
          class_id,
          subject_name,
          subject_code
      `;

      return { subject: inserted[0] };
    });

    if (result.notFound) {
      return NextResponse.json(
        { error: 'Class/Section not found' },
        { status: 404 }
      );
    }

    if (result.duplicate) {
      return NextResponse.json(
        { error: 'This subject already exists for this class' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        message: 'Subject added successfully',
        subject: result.subject,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error adding subject:', error);
    return NextResponse.json(
      { error: 'Failed to add subject' },
      { status: 500 }
    );
  }
}

// PUT: Update subject
export async function PUT(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();

    const subjectId = Number(body.subject_id);
    const subjectName = String(body.subject_name || '').trim();
    const subjectCode = String(body.subject_code || '').trim();

    if (
      !Number.isSafeInteger(subjectId) ||
      subjectId <= 0 ||
      !subjectName
    ) {
      return NextResponse.json(
        { error: 'Valid subject_id and subject_name are required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      UPDATE public.subject_master
      SET
        subject_name = ${subjectName},
        subject_code = ${subjectCode || null},
        modified_datetime = NOW(),
        version_no = COALESCE(version_no, 0) + 1
      WHERE subject_id = ${subjectId}
        AND tenant_id = ${auth.user.tenant_id}
        AND (record_status IS NULL OR record_status = 'Active')
      RETURNING
        subject_id,
        class_id,
        subject_name,
        subject_code
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'Subject not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: 'Subject updated successfully',
      subject: rows[0],
    });
  } catch (error) {
    console.error('Error updating subject:', error);
    return NextResponse.json(
      { error: 'Failed to update subject' },
      { status: 500 }
    );
  }
}

// DELETE: Soft delete subject
export async function DELETE(request) {
  const auth = checkAuth(request);
  if (auth.response) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const subjectId = Number(searchParams.get('subject_id'));

    if (!Number.isSafeInteger(subjectId) || subjectId <= 0) {
      return NextResponse.json(
        { error: 'Valid subject_id is required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      UPDATE public.subject_master
      SET
        record_status = 'Inactive',
        modified_datetime = NOW(),
        version_no = COALESCE(version_no, 0) + 1
      WHERE subject_id = ${subjectId}
        AND tenant_id = ${auth.user.tenant_id}
        AND (record_status IS NULL OR record_status = 'Active')
      RETURNING subject_id
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'Subject not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: 'Subject deactivated successfully',
      subject_id: rows[0].subject_id,
    });
  } catch (error) {
    console.error('Error deleting subject:', error);
    return NextResponse.json(
      { error: 'Failed to delete subject' },
      { status: 500 }
    );
  }
}
