import { NextResponse } from 'next/server';
import { sql, transaction } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// ============================================================================
// HELPERS
// ============================================================================

function normalizePhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  const normalized =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
        ? digits.slice(1)
        : digits;

  return /^[6-9]\d{9}$/.test(normalized) ? normalized : null;
}

function normalizeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase() || null;
}

function isValidEmail(email) {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

function friendlyDbError(error) {
  const msg = String(error?.message || '');
  const code = error?.code;

  if (code === '23505' || /duplicate key/i.test(msg)) {
    if (msg.includes('student_email')) return 'This student email is already used by another student.';
    if (msg.includes('admission_no')) return 'A student with this admission number already exists.';
    return 'A duplicate record was detected. Please check the values and try again.';
  }

  if (code === '23503' || /foreign key/i.test(msg)) {
    return 'A referenced record does not exist.';
  }

  return 'Something went wrong while saving. Please try again or contact support.';
}

class ParentIdentityConflict extends Error {
  constructor(message) {
    super(message);
    this.name = 'ParentIdentityConflict';
    this.status = 409;
  }
}

class RequestValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RequestValidationError';
    this.status = 400;
  }
}

const RELATIONSHIPS = [
  { type: 'parent1', prefix: 'parent1', legacyIndex: 0 },
  { type: 'parent2', prefix: 'parent2', legacyIndex: 1 },
  { type: 'guardian', prefix: 'guardian', legacyIndex: null },
];

function relationshipFieldsProvided(body, prefix) {
  return ['name', 'phone', 'email'].some((field) =>
    Object.prototype.hasOwnProperty.call(body, `${prefix}_${field}`)
  );
}

function getRelationshipDetails(body, prefix) {
  const name = body[`${prefix}_name`] == null
    ? null
    : String(body[`${prefix}_name`]).trim() || null;

  const email = normalizeEmail(body[`${prefix}_email`]);

  const rawPhone = body[`${prefix}_phone`] == null
    ? ''
    : String(body[`${prefix}_phone`]).trim();

  const phone = rawPhone ? normalizePhone(rawPhone) : null;

  if (rawPhone && !phone) {
    throw new RequestValidationError(
      `${prefix} phone must be a valid 10-digit mobile number.`
    );
  }

  if (email && !isValidEmail(email)) {
    throw new RequestValidationError(`${prefix} email is invalid.`);
  }

  return { name, email, phone };
}

function sameParentDetails(existing, candidate) {
  return (
    normalizeName(existing.full_name) === normalizeName(candidate.name) &&
    (!candidate.phone || normalizePhone(existing.phone) === candidate.phone) &&
    normalizeEmail(existing.email) === candidate.email
  );
}

/**
 * Find an existing Parent or create a new one.
 *
 * Email exists:
 *   Match email + name, and phone when supplied.
 *
 * Email absent:
 *   Match name + phone.
 *
 * Never overwrite an existing person's details just because the email matches.
 */
async function findOrCreateParent(tx, tenantId, details) {
  const { name, email, phone } = details;

  if (!name && !email && !phone) return null;

  if (email) {
    const existingRows = await tx`
      SELECT parent_id, full_name, email, phone
      FROM public.parent_master
      WHERE tenant_id = ${tenantId}
        AND LOWER(TRIM(email)) = ${email}
      LIMIT 2
    `;

    if (existingRows.length > 0) {
      const existing = existingRows[0];

      if (existingRows.length > 1 || !sameParentDetails(existing, details)) {
        throw new ParentIdentityConflict(
          `The email ${email} is already linked to a different Parent profile. Please verify the name and phone.`
        );
      }

      return existing.parent_id;
    }

    // Do nothing on a concurrent duplicate email.
    // Never update another Parent's details.
    const insertedRows = await tx`
      INSERT INTO public.parent_master (
        tenant_id,
        full_name,
        email,
        phone
      )
      VALUES (
        ${tenantId},
        ${name},
        ${email},
        ${phone}
      )
      ON CONFLICT (tenant_id, email)
      WHERE email IS NOT NULL
      DO NOTHING
      RETURNING parent_id
    `;

    if (insertedRows.length > 0) {
      return insertedRows[0].parent_id;
    }

    // Another request may have inserted this email after our first SELECT.
    const racedRows = await tx`
      SELECT parent_id, full_name, email, phone
      FROM public.parent_master
      WHERE tenant_id = ${tenantId}
        AND LOWER(TRIM(email)) = ${email}
      LIMIT 2
    `;

    if (
      racedRows.length === 1 &&
      sameParentDetails(racedRows[0], details)
    ) {
      return racedRows[0].parent_id;
    }

    throw new ParentIdentityConflict(
      `The email ${email} is already linked to a different Parent profile. Please verify the details.`
    );
  }

  // Without email, use exact Name + Phone matching.
  if (name && phone) {
    const candidates = await tx`
      SELECT parent_id, full_name, email, phone
      FROM public.parent_master
      WHERE tenant_id = ${tenantId}
        AND LOWER(TRIM(COALESCE(full_name, ''))) = ${normalizeName(name)}
    `;

    const matches = candidates.filter(
      (row) => normalizePhone(row.phone) === phone
    );

    if (matches.length === 1) return matches[0].parent_id;

    if (matches.length > 1) {
      throw new ParentIdentityConflict(
        'More than one Parent record has the same name and phone number. Please verify the details.'
      );
    }
  }

  // No reliable existing match: create a separate Parent record.
  const insertedRows = await tx`
    INSERT INTO public.parent_master (
      tenant_id,
      full_name,
      email,
      phone
    )
    VALUES (
      ${tenantId},
      ${name},
      NULL,
      ${phone}
    )
    RETURNING parent_id
  `;

  return insertedRows[0].parent_id;
}

async function getCurrentRelationshipMap(
  tx,
  tenantId,
  studentId,
  type,
  legacyParentRow
) {
  const rows = await tx`
    SELECT id, parent_id
    FROM public.parent_student_map
    WHERE tenant_id = ${tenantId}
      AND student_id = ${studentId}
      AND (
        (${type} = 'parent1' AND LOWER(TRIM(relationship_type)) IN ('parent1', 'parent 1', 'parent_1'))
        OR (${type} = 'parent2' AND LOWER(TRIM(relationship_type)) IN ('parent2', 'parent 2', 'parent_2'))
        OR (${type} = 'guardian' AND LOWER(TRIM(relationship_type)) = 'guardian')
      )
    ORDER BY id
    LIMIT 1
  `;

  // Older backfill used generic relationship_type = 'parent'.
  return rows[0] || legacyParentRow || null;
}

async function updateMappedParent(tx, tenantId, parentId, details) {
  const { name, email, phone } = details;

  if (email) {
    const conflicts = await tx`
      SELECT parent_id
      FROM public.parent_master
      WHERE tenant_id = ${tenantId}
        AND LOWER(TRIM(email)) = ${email}
        AND parent_id <> ${parentId}
      LIMIT 1
    `;

    if (conflicts.length > 0) {
      throw new ParentIdentityConflict(
        `The email ${email} is already linked to another Parent profile.`
      );
    }
  }

  const updated = await tx`
    UPDATE public.parent_master
    SET
      full_name = ${name},
      email = ${email},
      phone = ${phone},
      updated_at = NOW()
    WHERE tenant_id = ${tenantId}
      AND parent_id = ${parentId}
    RETURNING parent_id
  `;

  if (!updated.length) {
    throw new ParentIdentityConflict(
      'Existing Parent profile not found.'
    );
  }

  return updated[0].parent_id;
}
async function saveOneRelationship(
  tx,
  tenantId,
  studentId,
  relationship,
  legacyParentRow,
  body
) {
  const { type, prefix } = relationship;
  const details = getRelationshipDetails(body, prefix);

  const currentMap = await getCurrentRelationshipMap(
    tx,
    tenantId,
    studentId,
    type,
    legacyParentRow
  );

  // Empty fields: remove only this Student's relationship.
  if (!details.name && !details.email && !details.phone) {
    if (currentMap) {
      await tx`
        DELETE FROM public.parent_student_map
        WHERE tenant_id = ${tenantId}
          AND id = ${currentMap.id}
      `;
    }
    return;
  }

  const parentId = currentMap
    ? await updateMappedParent(tx, tenantId, currentMap.parent_id, details)
    : await findOrCreateParent(tx, tenantId, details);

  if (currentMap) {
    const duplicateRows = await tx`
      SELECT id
      FROM public.parent_student_map
      WHERE tenant_id = ${tenantId}
        AND parent_id = ${parentId}
        AND student_id = ${studentId}
        AND relationship_type = ${type}
        AND id <> ${currentMap.id}
      LIMIT 1
    `;

    if (duplicateRows.length > 0) {
      await tx`
        DELETE FROM public.parent_student_map
        WHERE tenant_id = ${tenantId}
          AND id = ${currentMap.id}
      `;
    } else {
      await tx`
        UPDATE public.parent_student_map
        SET
          parent_id = ${parentId},
          relationship_type = ${type}
        WHERE tenant_id = ${tenantId}
          AND id = ${currentMap.id}
      `;
    }
  } else {
    await tx`
      INSERT INTO public.parent_student_map (
        tenant_id,
        parent_id,
        student_id,
        relationship_type
      )
      VALUES (
        ${tenantId},
        ${parentId},
        ${studentId},
        ${type}
      )
    `;
  }
}

async function saveStudentRelationships(tx, tenantId, studentId, body) {
  const legacyParentRows = await tx`
    SELECT id, parent_id
    FROM public.parent_student_map
    WHERE tenant_id = ${tenantId}
      AND student_id = ${studentId}
      AND LOWER(TRIM(relationship_type)) = 'parent'
    ORDER BY id
  `;

  for (const relationship of RELATIONSHIPS) {
    if (!relationshipFieldsProvided(body, relationship.prefix)) continue;

    const legacyParentRow = relationship.legacyIndex == null
      ? null
      : legacyParentRows[relationship.legacyIndex] || null;

    await saveOneRelationship(
      tx,
      tenantId,
      studentId,
      relationship,
      legacyParentRow,
      body
    );
  }
}
// ============================================================================
// GET /api/students
// ============================================================================

export async function GET(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const tenantId = auth.user.tenant_id;

    const { students, parentRows } = await transaction(async (tx) => {
      const students = await tx`
        SELECT
          s.student_id,
          s.admission_no,
          s.full_name,
          s.class_id,
          s.section,
          s.roll_no,
          s.student_phone,
          s.student_email,
          s.guardian_name,
          s.guardian_phone,
          s.guardian_email,
          s.record_status,
          s.is_active,
          COALESCE(s.class_name, c.class_name) AS class_name
        FROM public.student_master s
        LEFT JOIN public.class_master c
          ON c.class_id = s.class_id
         AND c.tenant_id = s.tenant_id
        WHERE s.tenant_id = ${tenantId}
          AND s.record_status IS NOT NULL
        ORDER BY s.admission_no
      `;

      const parentRows = await tx`
        SELECT
          psm.student_id,
          psm.id AS map_id,
          psm.relationship_type,
          pm.parent_id,
          pm.full_name,
          pm.phone,
          pm.email
        FROM public.parent_student_map psm
        INNER JOIN public.parent_master pm
          ON pm.parent_id = psm.parent_id
         AND pm.tenant_id = psm.tenant_id
        WHERE psm.tenant_id = ${tenantId}
        ORDER BY psm.student_id, psm.id
      `;

      return { students, parentRows };
    });

    const byStudent = new Map();

    for (const row of parentRows) {
      const key = String(row.student_id);

      if (!byStudent.has(key)) {
        byStudent.set(key, {
          parent1: null,
          parent2: null,
          guardian: null,
          legacyParents: [],
        });
      }

      const group = byStudent.get(key);
      const type = String(row.relationship_type || '').trim().toLowerCase();

      const parent = {
        parent_id: row.parent_id,
        name: row.full_name || '',
        phone: row.phone || '',
        email: row.email || '',
      };

      if (['parent1', 'parent 1', 'parent_1'].includes(type)) {
        group.parent1 ||= parent;
      } else if (['parent2', 'parent 2', 'parent_2'].includes(type)) {
        group.parent2 ||= parent;
      } else if (type === 'guardian') {
        group.guardian ||= parent;
      } else if (type === 'parent') {
        group.legacyParents.push(parent);
      }
    }

    const mappedStudents = students.map((student) => {
      const group = byStudent.get(String(student.student_id)) || {
        parent1: null,
        parent2: null,
        guardian: null,
        legacyParents: [],
      };

      const parent1 = group.parent1 || group.legacyParents[0] || null;

      const legacyParent2 =
        group.parent1 && group.legacyParents.length === 1
          ? group.legacyParents[0]
          : group.legacyParents[1];

      const parent2 = group.parent2 || legacyParent2 || null;
      const guardian = group.guardian;

      return {
        ...student,
        class_name: student.class_name || '-',

        // Old records stored Parent 1 in student_master.guardian_*.
        // Keep this fallback only for legacy Parent 1 data.
      parent1_name: parent1
  ? (parent1.name || '')
  : (student.guardian_name || ''),

parent1_phone: parent1
  ? (parent1.phone || '')
  : (student.guardian_phone || ''),

parent1_email: parent1
  ? (parent1.email || '')
  : (student.guardian_email || ''),

parent2_name: parent2?.name || '',
parent2_phone: parent2?.phone || '',
parent2_email: parent2?.email || '',

        guardian_name: guardian?.name || '',
        guardian_phone: guardian?.phone || '',
        guardian_email: guardian?.email || '',
      };
    });

    return NextResponse.json(mappedStudents);

  } catch (error) {
    console.error('Database error in students API GET:', error);

    return NextResponse.json(
      { error: 'Failed to retrieve students.' },
      { status: 500 }
    );
  }
}

// ============================================================================
// POST /api/students
// ============================================================================

export async function POST(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const tenantId = auth.user.tenant_id;

    if (!body.admission_no || !body.full_name) {
      return NextResponse.json(
        { error: 'Admission number and student name are required.' },
        { status: 400 }
      );
    }

    if (!body.parent1_name?.trim() || !body.parent1_phone) {
      return NextResponse.json(
        { error: 'Parent 1 name and phone are required.' },
        { status: 400 }
      );
    }

    const result = await transaction(async (tx) => {
      const classRows = await tx`
        SELECT class_id, class_name, section_name
        FROM public.class_master
        WHERE class_id = ${body.class_id}
          AND class_name = ${body.class_name}
          AND section_name = ${body.section}
          AND tenant_id = ${tenantId}
          AND record_status = 'Active'
        LIMIT 1
      `;

      if (!classRows.length) {
        return { invalidClass: true };
      }

      const selectedClass = classRows[0];

      const studentResult = await tx`
        INSERT INTO public.student_master (
          tenant_id,
          admission_no,
          full_name,
          class_id,
          class_name,
          section,
          roll_no,
          student_phone,
          student_email,
          guardian_name,
          guardian_phone,
          guardian_email,
          record_status,
          is_active
        )
        VALUES (
          ${tenantId},
          ${String(body.admission_no).trim()},
          ${String(body.full_name).trim()},
          ${selectedClass.class_id},
          ${selectedClass.class_name},
          ${selectedClass.section_name},
          ${body.roll_no || null},
          ${body.student_phone ? normalizePhone(body.student_phone) : null},
          ${body.student_email || null},

          -- These legacy columns now store actual Guardian details.
          ${body.guardian_name?.trim() || null},
          ${body.guardian_phone ? normalizePhone(body.guardian_phone) : null},
          ${body.guardian_email?.trim() || null},

          'Active',
          true
        )
        RETURNING student_id
      `;

      const studentId = studentResult[0].student_id;

      // Save Parent 1, Parent 2 and Guardian independently.
      await saveStudentRelationships(tx, tenantId, studentId, body);

      return { studentId };
    });

    if (result.invalidClass) {
      return NextResponse.json(
        { error: 'Selected class and section combination is invalid.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Student added successfully',
      id: result.studentId,
    });

  } catch (error) {
    console.error('Error adding student:', error);

    const status = error.status || 500;

    return NextResponse.json(
      { error: error.status ? error.message : friendlyDbError(error) },
      { status }
    );
  }
}
// ============================================================================
// PUT /api/students
// ============================================================================

export async function PUT(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { admission_no, status } = body;
    const tenantId = auth.user.tenant_id;

    if (!admission_no) {
      return NextResponse.json(
        { error: 'Student ID is required' },
        { status: 400 }
      );
    }

    // Status-only update: Parent/Guardian mappings remain untouched.
    if (status !== undefined && !body.full_name) {
      const newStatus = status === 'Active' ? 'Active' : 'Inactive';
      const newIsActive = newStatus === 'Active';

      const result = await sql`
        UPDATE public.student_master
        SET
          record_status = ${newStatus},
          is_active = ${newIsActive}
        WHERE admission_no = ${admission_no}
          AND tenant_id = ${tenantId}
        RETURNING *
      `;

      if (result.length === 0) {
        return NextResponse.json(
          { error: 'Student not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        student: result[0],
      });
    }

    const requiredFields = [
      'admission_no',
      'full_name',
      'class_id',
      'class_name',
      'section',
    ];

    const missingFields = requiredFields.filter(
      (field) =>
        body[field] === undefined ||
        body[field] === null ||
        body[field] === ''
    );

    if (missingFields.length > 0) {
      return NextResponse.json(
        { error: `Missing required fields: ${missingFields.join(', ')}` },
        { status: 400 }
      );
    }

    const result = await transaction(async (tx) => {
      const classRows = await tx`
        SELECT class_id, class_name, section_name
        FROM public.class_master
        WHERE class_id = ${body.class_id}
          AND class_name = ${body.class_name}
          AND section_name = ${body.section}
          AND tenant_id = ${tenantId}
          AND record_status = 'Active'
        LIMIT 1
      `;

      if (!classRows.length) {
        return { invalidClass: true };
      }

      const selectedClass = classRows[0];

      const studentRows = await tx`
        UPDATE public.student_master
        SET
          full_name = ${String(body.full_name).trim()},
          class_id = ${selectedClass.class_id},
          class_name = ${selectedClass.class_name},
          section = ${selectedClass.section_name},
          roll_no = ${body.roll_no || null},
          student_phone = ${body.student_phone ? normalizePhone(body.student_phone) : null},
          student_email = ${body.student_email || null},
          guardian_name = ${body.guardian_name?.trim() || null},
          guardian_phone = ${body.guardian_phone ? normalizePhone(body.guardian_phone) : null},
          guardian_email = ${body.guardian_email?.trim() || null}
        WHERE admission_no = ${admission_no}
          AND tenant_id = ${tenantId}
        RETURNING student_id
      `;

      if (!studentRows.length) {
        return { notFound: true };
      }

      await saveStudentRelationships(
        tx,
        tenantId,
        studentRows[0].student_id,
        body
      );

      return { studentId: studentRows[0].student_id };
    });

    if (result.invalidClass) {
      return NextResponse.json(
        { error: 'Selected class and section combination is invalid.' },
        { status: 400 }
      );
    }

    if (result.notFound) {
      return NextResponse.json(
        { error: 'Student not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Student updated successfully',
    });

  } catch (error) {
    console.error('Error updating student:', error);

    const status = error.status || 500;

    return NextResponse.json(
      { error: error.status ? error.message : friendlyDbError(error) },
      { status }
    );
  }
}

// ============================================================================
// DELETE /api/students
// ============================================================================

export async function DELETE(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    const result = await sql`
      UPDATE public.student_master
      SET
        record_status = 'Deleted',
        is_active = false
      WHERE admission_no = ${id}
        AND tenant_id = ${auth.user.tenant_id}
      RETURNING *
    `;

    if (result.length === 0) {
      return NextResponse.json(
        { error: 'Student not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting student:', error);

    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 500 }
    );
  }
}