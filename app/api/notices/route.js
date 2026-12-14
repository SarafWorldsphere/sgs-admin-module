
import { NextResponse } from 'next/server';
import { sql } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// ============================================================================
// GET â€” Fetch notices and parents
// ============================================================================

export async function GET(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);

    // Parent lookup
    if (searchParams.get('lookup') === 'parents') {
      const parents = await sql`
        SELECT parent_id, full_name, email, phone
        FROM parent_master
        WHERE record_status IS DISTINCT FROM 'Deleted'
        ORDER BY full_name ASC
      `;

      return NextResponse.json(parents);
    }

    // Fetch notices
    const notices = await sql`
      SELECT
        notice_id AS id,
        notice_title AS title,
        notice_text AS message,
        notice_date AS date,
        applicable_class,
        recipient_role,
        target_type,
        target_details,
        record_status AS status
      FROM notice_board
      WHERE record_status IS DISTINCT FROM 'Deleted'
      ORDER BY created_datetime DESC
    `;

    return NextResponse.json(notices);

  } catch (error) {
    console.error('Error fetching notices:', error);

    return NextResponse.json(
      { error: 'Failed to fetch notices' },
      { status: 500 }
    );
  }
}

// ============================================================================
// POST â€” Create or update notice
// ============================================================================

export async function POST(request) {
  try {
    const body = await request.json();

    const {
      id,
      title,
      message,
      date,
      applicable_class
    } = body;

    const hasTargeting = Object.prototype.hasOwnProperty.call(
      body,
      'recipient_role'
    );

    const recipientRole = hasTargeting ? body.recipient_role : null;
    const targetType = hasTargeting ? body.target_type : null;

    let targetDetails = hasTargeting
      ? (body.target_details ?? {})
      : null;

    // Required fields
    if (!title?.trim() || !message?.trim() || !date) {
      return NextResponse.json(
        { error: 'Title, message and date are required' },
        { status: 400 }
      );
    }

    // India date validation â€” today and future dates only
    const todayParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());

    const todayValues = Object.fromEntries(
      todayParts
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, part.value])
    );

    const today = `${todayValues.year}-${todayValues.month}-${todayValues.day}`;

    if (date !== today) {
      return NextResponse.json(
        {
          error: `Only today date is allowed: ${today}.`
        },
        { status: 400 }
      );
    }

    // ========================================================================
    // Validate recipient targeting
    // ========================================================================

    if (hasTargeting) {
      const allowedTargets = {
        all: ['all'],
        student: ['all', 'individual', 'class', 'section', 'selected'],
        teacher: ['all', 'individual', 'subject', 'class_teacher'],
        parent: ['all', 'individual', 'student_parent']
      };

      if (
        !Object.prototype.hasOwnProperty.call(
          allowedTargets,
          recipientRole
        ) ||
        !allowedTargets[recipientRole].includes(targetType)
      ) {
        return NextResponse.json(
          { error: 'Invalid recipient role or target type' },
          { status: 400 }
        );
      }

      if (
        !targetDetails ||
        typeof targetDetails !== 'object' ||
        Array.isArray(targetDetails)
      ) {
        return NextResponse.json(
          { error: 'target_details must be a JSON object' },
          { status: 400 }
        );
      }

      // Student â€” individual
      if (
        recipientRole === 'student' &&
        targetType === 'individual' &&
        !targetDetails.student_id
      ) {
        return NextResponse.json(
          { error: 'Please select a student' },
          { status: 400 }
        );
      }

      // Student â€” class, section, selected
      if (
        recipientRole === 'student' &&
        ['class', 'section', 'selected'].includes(targetType) &&
        !targetDetails.class_id
      ) {
        return NextResponse.json(
          { error: 'Please select a class' },
          { status: 400 }
        );
      }

      // Student â€” section
      if (
        recipientRole === 'student' &&
        targetType === 'section' &&
        !targetDetails.section
      ) {
        return NextResponse.json(
          { error: 'Please select a section' },
          { status: 400 }
        );
      }

      // Student â€” selected students
      if (
        recipientRole === 'student' &&
        targetType === 'selected' &&
        (
          !Array.isArray(targetDetails.student_ids) ||
          !targetDetails.student_ids.length
        )
      ) {
        return NextResponse.json(
          { error: 'Please select at least one student' },
          { status: 400 }
        );
      }

      // Teacher â€” individual
      if (
        recipientRole === 'teacher' &&
        targetType === 'individual' &&
        !targetDetails.teacher_id
      ) {
        return NextResponse.json(
          { error: 'Please select a teacher' },
          { status: 400 }
        );
      }

      // Teacher â€” class teacher
      if (
        recipientRole === 'teacher' &&
        targetType === 'class_teacher' &&
        !targetDetails.class_id
      ) {
        return NextResponse.json(
          { error: 'Please select a class' },
          { status: 400 }
        );
      }

      // Teacher â€” subject
      if (
        recipientRole === 'teacher' &&
        targetType === 'subject' &&
        !targetDetails.subject_name
      ) {
        return NextResponse.json(
          { error: 'Please select a subject' },
          { status: 400 }
        );
      }

      // Parent â€” individual
      if (
        recipientRole === 'parent' &&
        targetType === 'individual'
      ) {
        if (!targetDetails.parent_id) {
          return NextResponse.json(
            { error: 'Please select a parent' },
            { status: 400 }
          );
        }

        const parentRows = await sql`
          SELECT parent_id
          FROM parent_master
          WHERE parent_id::text = ${String(targetDetails.parent_id)}
            AND record_status IS DISTINCT FROM 'Deleted'
          LIMIT 1
        `;

        if (!parentRows.length) {
          return NextResponse.json(
            { error: 'Selected parent was not found' },
            { status: 400 }
          );
        }

        targetDetails = {
          parent_id: parentRows[0].parent_id
        };
      }

      // Parent â€” linked to a student
      if (
        recipientRole === 'parent' &&
        targetType === 'student_parent'
      ) {
        if (!targetDetails.student_id) {
          return NextResponse.json(
            { error: 'Please select a student' },
            { status: 400 }
          );
        }

        const studentRows = await sql`
          SELECT student_id
          FROM student_master
          WHERE student_id::text = ${String(targetDetails.student_id)}
            AND record_status IS DISTINCT FROM 'Deleted'
          LIMIT 1
        `;

        if (!studentRows.length) {
          return NextResponse.json(
            { error: 'Selected student was not found' },
            { status: 400 }
          );
        }

        const linkedParents = await sql`
          SELECT DISTINCT pm.parent_id
          FROM parent_student_map psm
          INNER JOIN parent_master pm
            ON pm.parent_id = psm.parent_id
          WHERE psm.student_id = ${studentRows[0].student_id}
            AND pm.record_status IS DISTINCT FROM 'Deleted'
          ORDER BY pm.parent_id
        `;

        if (!linkedParents.length) {
          return NextResponse.json(
            {
              error: 'No parent records are mapped to the selected student'
            },
            { status: 400 }
          );
        }

        targetDetails = {
          student_id: studentRows[0].student_id,
          parent_ids: linkedParents.map((row) => row.parent_id)
        };
      }
    }

    const targetDetailsJson = hasTargeting
      ? JSON.stringify(targetDetails)
      : null;

    // ========================================================================
    // UPDATE existing notice
    // ========================================================================

    if (id) {
      const result = await sql`
        UPDATE notice_board
        SET
          notice_title = ${title},
          notice_text = ${message},
          notice_date = ${date},
          applicable_class = ${applicable_class || 'all'},
          recipient_role = CASE
            WHEN ${hasTargeting} THEN ${recipientRole}
            ELSE recipient_role
          END,
          target_type = CASE
            WHEN ${hasTargeting} THEN ${targetType}
            ELSE target_type
          END,
          target_details = CASE
            WHEN ${hasTargeting} THEN ${targetDetailsJson}::jsonb
            ELSE target_details
          END
        WHERE notice_id = ${id}
        RETURNING *
      `;

      if (!result.length) {
        return NextResponse.json(
          { error: 'Notice not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        notice: result[0],
        message: 'Notice updated successfully'
      });
    }

    // ========================================================================
    // INSERT new notice
    // ========================================================================

    const result = await sql`
      INSERT INTO notice_board (
        notice_title,
        notice_text,
        notice_date,
        applicable_class,
        recipient_role,
        target_type,
        target_details,
        record_status
      )
      VALUES (
        ${title},
        ${message},
        ${date},
        ${applicable_class || 'all'},
        ${recipientRole},
        ${targetType},
        ${targetDetailsJson}::jsonb,
        'Active'
      )
      RETURNING *
    `;

    return NextResponse.json(
      {
        success: true,
        notice: result[0],
        message: 'Notice created successfully'
      },
      { status: 201 }
    );

  } catch (error) {
    console.error('Error saving notice:', error);

    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}

// ============================================================================
// PUT â€” Activate / Deactivate notice
// ============================================================================

export async function PUT(request) {
  try {
    const body = await request.json();

    const { id, status } = body;

    if (!id) {
      return NextResponse.json(
        { error: 'Notice id is required' },
        { status: 400 }
      );
    }

    if (!['Active', 'Inactive'].includes(status)) {
      return NextResponse.json(
        { error: 'status must be "Active" or "Inactive"' },
        { status: 400 }
      );
    }

    const result = await sql`
      UPDATE notice_board
      SET record_status = ${status}
      WHERE notice_id = ${id}
      RETURNING *
    `;

    if (!result.length) {
      return NextResponse.json(
        { error: 'Notice not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      notice: result[0]
    });

  } catch (error) {
    console.error('Error toggling notice status:', error);

    return NextResponse.json(
      { error: 'Failed to update status' },
      { status: 500 }
    );
  }
}

// ============================================================================
// DELETE â€” Soft delete notice
// ============================================================================

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { error: 'Notice id is required' },
        { status: 400 }
      );
    }

    const result = await sql`
      UPDATE notice_board
      SET record_status = 'Deleted'
      WHERE notice_id = ${id}
      RETURNING *
    `;

    if (!result.length) {
      return NextResponse.json(
        { error: 'Notice not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Notice deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting notice:', error);

    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}

