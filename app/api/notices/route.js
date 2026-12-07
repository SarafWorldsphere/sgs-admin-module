
import { NextResponse } from 'next/server';
import { sql } from '../../../lib/db';

// India timezone date: YYYY-MM-DD
function getIndiaTodayDate() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const values = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }

  return `${values.year}-${values.month}-${values.day}`;
}

// Convert JSONB/string/double-encoded JSON into an object.
function normalizeTargetDetails(value) {
  let details = value;

  for (let i = 0; i < 5 && typeof details === 'string'; i++) {
    try {
      details = JSON.parse(details);
    } catch {
      return {};
    }
  }

  if (
    !details ||
    typeof details !== 'object' ||
    Array.isArray(details)
  ) {
    return {};
  }

  return details;
}

// GET: Fetch notices and resolve recipient names.
export async function GET() {
  try {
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
      FROM sgs_notice_board
      WHERE record_status IN ('Active', 'Inactive')
      ORDER BY notice_date DESC, notice_id DESC
    `;

    const normalizedNotices = notices.map((notice) => ({
      ...notice,
      target_details: normalizeTargetDetails(notice.target_details),
    }));

    const parentIds = new Set();
    const studentIds = new Set();

    for (const notice of normalizedNotices) {
      const details = notice.target_details || {};

      if (
        notice.recipient_role === 'parent' &&
        notice.target_type === 'individual' &&
        details.parent_id
      ) {
        parentIds.add(String(details.parent_id));
      }

      if (
        notice.recipient_role === 'parent' &&
        notice.target_type === 'student_parent' &&
        details.student_id
      ) {
        studentIds.add(String(details.student_id));
      }
    }

    let parentRows = [];

    if (parentIds.size > 0 || studentIds.size > 0) {
      const parentIdList = [...parentIds];
      const studentIdList = [...studentIds];

      parentRows = await sql`
        SELECT DISTINCT
          pm.parent_id,
          pm.full_name,
          psm.student_id
        FROM sgs_parent_master pm
        LEFT JOIN sgs_parent_student_map psm
          ON psm.parent_id = pm.parent_id
        WHERE
          pm.parent_id::text = ANY(${parentIdList})
          OR psm.student_id::text = ANY(${studentIdList})
      `;
    }

    const enrichedNotices = normalizedNotices.map((notice) => {
      const details = notice.target_details || {};

      if (
        notice.recipient_role === 'parent' &&
        notice.target_type === 'individual'
      ) {
        const parent = parentRows.find(
          (row) =>
            String(row.parent_id) === String(details.parent_id)
        );

        return {
          ...notice,
          target_parent_names: parent?.full_name || null,
        };
      }

      if (
        notice.recipient_role === 'parent' &&
        notice.target_type === 'student_parent'
      ) {
        const names = [
          ...new Set(
            parentRows
              .filter(
                (row) =>
                  String(row.student_id) === String(details.student_id)
              )
              .map((row) => row.full_name)
              .filter(Boolean)
          ),
        ];

        return {
          ...notice,
          target_parent_names: names.join(', ') || null,
        };
      }

      return notice;
    });

    return NextResponse.json(enrichedNotices);
  } catch (error) {
    console.error('Error fetching notices:', error);

    return NextResponse.json(
      { error: 'Failed to fetch notices' },
      { status: 500 }
    );
  }
}

// POST: Create or update notification.
export async function POST(request) {
  try {
    const body = await request.json();

    const {
      id,
      title,
      message,
      date,
      applicable_class,
      recipient_role = null,
      target_type = null,
    } = body;

    const hasRecipientFields =
      Object.prototype.hasOwnProperty.call(body, 'recipient_role');

   let targetDetails = body.target_details ?? null;

if (targetDetails !== null) {
  let parsedDetails = targetDetails;

  try {
    for (let i = 0; i < 5 && typeof parsedDetails === 'string'; i++) {
      parsedDetails = JSON.parse(parsedDetails);
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid target_details JSON format' },
      { status: 400 }
    );
  }

  if (
    !parsedDetails ||
    typeof parsedDetails !== 'object' ||
    Array.isArray(parsedDetails)
  ) {
    return NextResponse.json(
      { error: 'target_details must be a JSON object, not a string or array' },
      { status: 400 }
    );
  }

  targetDetails = parsedDetails;
}

    // Notification date must be exactly today in India.
    const today = getIndiaTodayDate();

    if (date !== today) {
      return NextResponse.json(
        {
          error: `Notification date must be today (${today}). Past and future dates are not allowed.`,
        },
        { status: 400 }
      );
    }

    const allowedTargets = {
      all: ['all'],
      student: ['all', 'individual', 'class', 'section', 'selected'],
      teacher: ['all', 'individual', 'subject', 'class_teacher'],
      parent: ['all', 'individual', 'student_parent'],
    };

    if (recipient_role !== null) {
      if (!Object.prototype.hasOwnProperty.call(allowedTargets, recipient_role)) {
        return NextResponse.json(
          { error: 'Invalid recipient role' },
          { status: 400 }
        );
      }

      if (!allowedTargets[recipient_role].includes(target_type)) {
        return NextResponse.json(
          { error: 'Invalid target type for recipient role' },
          { status: 400 }
        );
      }

      if (
        !targetDetails ||
        typeof targetDetails !== 'object' ||
        Array.isArray(targetDetails)
      ) {
        targetDetails = {};
      }

  
      // Individual student notification validation.
      if (
        recipient_role === 'student' &&
        target_type === 'individual'
      ) {
        if (!targetDetails.student_id && !targetDetails.admission_no) {
          return NextResponse.json(
            { error: 'Please select a student' },
            { status: 400 }
          );
        }

        const student = targetDetails.student_id
          ? await sql`
              SELECT student_id
              FROM sgs_student_master
              WHERE student_id::text = ${String(targetDetails.student_id)}
                AND record_status = 'Active'
                AND is_active = true
              LIMIT 1
            `
          : await sql`
              SELECT student_id
              FROM sgs_student_master
              WHERE admission_no = ${targetDetails.admission_no}
                AND record_status = 'Active'
                AND is_active = true
              LIMIT 1
            `;

        if (!student.length) {
          return NextResponse.json(
            {
              error: 'Selected student was not found or is inactive',
            },
            { status: 400 }
          );
        }

        targetDetails = {
          student_id: student[0].student_id,
        };
      }

      // Selected students.
      if (
        recipient_role === 'student' &&
        target_type === 'selected'
      ) {
        if (
          !Array.isArray(targetDetails.student_ids) ||
          targetDetails.student_ids.length === 0
        ) {
          return NextResponse.json(
            { error: 'Please select at least one student' },
            { status: 400 }
          );
        }

        const studentIds = [
          ...new Set(targetDetails.student_ids.map(String)),
        ];

        const validStudents = await sql`
          SELECT student_id
          FROM sgs_student_master
          WHERE student_id::text = ANY(${studentIds})
            AND is_active = true
            AND record_status = 'Active'
        `;

        const validIds = new Set(
          validStudents.map((row) => String(row.student_id))
        );

        const invalidIds = studentIds.filter(
          (studentId) => !validIds.has(studentId)
        );

        if (invalidIds.length > 0) {
          return NextResponse.json(
            {
              error: 'One or more selected students are invalid or inactive',
              invalid_student_ids: invalidIds,
            },
            { status: 400 }
          );
        }

        targetDetails = {
          ...targetDetails,
          student_ids: validStudents.map((row) => row.student_id),
        };
      }

      // Parents of a particular student.
      if (
        recipient_role === 'parent' &&
        target_type === 'student_parent'
      ) {
        if (!targetDetails.student_id) {
          return NextResponse.json(
            { error: 'Please select a student' },
            { status: 400 }
          );
        }

        const student = await sql`
          SELECT student_id
          FROM sgs_student_master
          WHERE student_id::text = ${String(targetDetails.student_id)}
            AND is_active = true
            AND record_status = 'Active'
          LIMIT 1
        `;

        if (!student.length) {
          return NextResponse.json(
            { error: 'Selected student was not found or is inactive' },
            { status: 400 }
          );
        }

        targetDetails = {
          student_id: student[0].student_id,
        };
      }

      // Individual parent.
      if (
        recipient_role === 'parent' &&
        target_type === 'individual'
      ) {
        if (!targetDetails.email) {
          return NextResponse.json(
            { error: 'Please select a parent' },
            { status: 400 }
          );
        }

        const parent = await sql`
          SELECT parent_id
          FROM sgs_parent_master
          WHERE LOWER(email) = LOWER(${targetDetails.email})
            AND (
              record_status IS NULL
              OR record_status IN ('Active', 'Inactive')
            )
          LIMIT 1
        `;

        if (!parent.length) {
          return NextResponse.json(
            { error: 'Selected parent was not found in parent master' },
            { status: 400 }
          );
        }

        targetDetails = {
          parent_id: parent[0].parent_id,
        };
      }

      // Individual teacher.
      if (
        recipient_role === 'teacher' &&
        target_type === 'individual' &&
        !targetDetails.teacher_id
      ) {
        return NextResponse.json(
          { error: 'Please select a teacher' },
          { status: 400 }
        );
      }

      // Class-based student targeting.
      if (
        recipient_role === 'student' &&
        ['class', 'section', 'selected'].includes(target_type) &&
        !targetDetails.class_id
      ) {
        return NextResponse.json(
          { error: 'Please select a class' },
          { status: 400 }
        );
      }

      // Section targeting.
      if (
        recipient_role === 'student' &&
        target_type === 'section' &&
        !targetDetails.section
      ) {
        return NextResponse.json(
          { error: 'Please select a section' },
          { status: 400 }
        );
      }

      // Subject teacher targeting.
      if (
        recipient_role === 'teacher' &&
        target_type === 'subject' &&
        !targetDetails.subject_name
      ) {
        return NextResponse.json(
          { error: 'Please select a subject' },
          { status: 400 }
        );
      }
    }

    // Stringify exactly once. PostgreSQL stores this as a JSONB object.
  const cleanTargetDetails =
  targetDetails === null
    ? null
    : normalizeTargetDetails(targetDetails);

console.log('BEFORE DB:', {
  value: cleanTargetDetails,
  type: typeof cleanTargetDetails,
  isArray: Array.isArray(cleanTargetDetails),
});

const targetJson = cleanTargetDetails;
    if (id) {
      const result = await sql`
        UPDATE sgs_notice_board
        SET
          notice_title = ${title},
          notice_text = ${message},
          notice_date = ${date},
          applicable_class = ${applicable_class || 'all'},
          recipient_role = CASE
            WHEN ${hasRecipientFields}
            THEN ${recipient_role}
            ELSE recipient_role
          END,
          target_type = CASE
            WHEN ${hasRecipientFields}
            THEN ${target_type}
            ELSE target_type
          END,
          target_details = CASE
            WHEN ${hasRecipientFields}
            THEN ${targetJson}::jsonb
            ELSE target_details
          END
        WHERE notice_id = ${id}
        RETURNING *
      `;
      console.log('AFTER DB INSERT:', {
  value: result[0]?.target_details,
  type: typeof result[0]?.target_details,
});

      if (!result.length) {
        return NextResponse.json(
          { error: 'Notice not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        notice: {
          ...result[0],
          target_details: normalizeTargetDetails(result[0].target_details),
        },
        message: 'Notice updated successfully',
      });
    }

    const result = await sql`
      INSERT INTO sgs_notice_board (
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
        ${recipient_role},
        ${target_type},
        ${targetJson}::jsonb,
        'Active'
      )
      RETURNING *
    `;

    return NextResponse.json(
      {
        success: true,
        notice: {
          ...result[0],
          target_details: normalizeTargetDetails(result[0].target_details),
        },
        message: 'Notice created successfully',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error saving notice:', error);

    return NextResponse.json(
      { error: error.message || 'Failed to save notice' },
      { status: 500 }
    );
  }
}

// PUT: Change notice status.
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
        { error: 'Invalid status' },
        { status: 400 }
      );
    }

    const result = await sql`
      UPDATE sgs_notice_board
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
      notice: result[0],
    });
  } catch (error) {
    console.error('Error updating notice status:', error);

    return NextResponse.json(
      { error: 'Failed to update status' },
      { status: 500 }
    );
  }
}

// DELETE: Soft delete notice.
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
      UPDATE sgs_notice_board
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
      message: 'Notice deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting notice:', error);

    return NextResponse.json(
      { error: error.message || 'Failed to delete notice' },
      { status: 500 }
    );
  }
}
