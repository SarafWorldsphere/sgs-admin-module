import { NextResponse } from 'next/server';
import { sql } from '../../../lib/db';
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
  if (!/^[6-9]\d{9}$/.test(normalized)) return null;
  return normalized;
}

function isGmailEmail(email) {
  if (!email || !String(email).trim()) return true;
  return /^[^\s@]+@gmail\.com$/i.test(String(email).trim());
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

// ============================================================================
// GET /api/students
// ============================================================================

export async function GET(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const students = await sql`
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
      FROM student_master s
      LEFT JOIN class_master c ON c.class_id = s.class_id AND c.tenant_id = s.tenant_id
      WHERE s.record_status IS NOT NULL
      ORDER BY s.admission_no
    `;
    
    const mappedStudents = students.map(s => ({
      ...s,
      class_name: s.class_name || '-',
      parent1_name: s.guardian_name || '-', 
      parent1_phone: s.guardian_phone || '-', 
      parent1_email: s.guardian_email || '-',
      parent2_name: '-', parent2_phone: '-', parent2_email: '-'
    }));

    return NextResponse.json(mappedStudents);
  } catch (error) {
    console.error('🔥 Database error in students API:', error.message);
    return NextResponse.json([], { status: 200 });
  }
}

// ============================================================================
// POST /api/students
// ============================================================================

export async function POST(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const body = await request.json();

    const classRows = await sql`
      SELECT class_id, class_name, section_name
      FROM class_master
      WHERE class_id = ${body.class_id}
        AND class_name = ${body.class_name}
        AND section_name = ${body.section}
        AND tenant_id = ${auth.user.tenant_id}
        AND record_status = 'Active'
      LIMIT 1
    `;

    if (!classRows.length) {
      return NextResponse.json(
        { error: 'Selected class and section combination is invalid.' },
        { status: 400 }
      );
    }

    const selectedClass = classRows[0];

    const studentResult = await sql`
      INSERT INTO student_master (
        admission_no, full_name, class_id, class_name, section, roll_no,
        student_phone, student_email,
        guardian_name, guardian_phone, guardian_email,
        record_status, is_active
      ) VALUES (
        ${body.admission_no},
        ${body.full_name},
        ${selectedClass.class_id},
        ${selectedClass.class_name},
        ${selectedClass.section_name},
        ${body.roll_no || null},
        ${body.student_phone || null},
        ${body.student_email || null},
        ${body.parent1_name || null},
        ${body.parent1_phone || null},
        ${body.parent1_email || null},
        'Active',
        true
      )
      RETURNING student_id
    `;

    return NextResponse.json({
      success: true,
      message: 'Student added successfully',
      id: studentResult[0].student_id
    });
  } catch (error) {
    console.error('🔥 Error adding student:', error.message);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}

// ============================================================================
// PUT /api/students
// ============================================================================

export async function PUT(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const body = await request.json();
    const { admission_no, status } = body;

    if (!admission_no) return NextResponse.json({ error: 'Student ID is required' }, { status: 400 });

    // Status Toggle
    if (status !== undefined && !body.full_name) {
      const newStatus = status === 'Active' ? 'Active' : 'Inactive';
      const newIsActive = newStatus === 'Active';
      const result = await sql`
        UPDATE student_master
        SET record_status = ${newStatus}, is_active = ${newIsActive}
        WHERE admission_no = ${admission_no} RETURNING *
      `;
      if (result.length === 0) return NextResponse.json({ error: 'Student not found' }, { status: 404 });
      return NextResponse.json({ success: true, student: result[0] });
    }

   // Full Update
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
  console.error('Student update missing fields:', missingFields);

  return NextResponse.json(
    { error: `Missing required fields: ${missingFields.join(', ')}` },
    { status: 400 }
  );
}
const classRows = await sql`
  SELECT class_id, class_name, section_name
  FROM class_master
  WHERE class_id = ${body.class_id}
    AND class_name = ${body.class_name}
    AND section_name = ${body.section}
    AND tenant_id = ${auth.user.tenant_id}
    AND record_status = 'Active'
  LIMIT 1
`;

if (!classRows.length) {
  return NextResponse.json(
    { error: 'Selected class and section combination is invalid.' },
    { status: 400 }
  );
}

const selectedClass = classRows[0];

const result = await sql`
  UPDATE student_master SET
    full_name = ${body.full_name},
    class_id = ${selectedClass.class_id},
    class_name = ${selectedClass.class_name},
    section = ${selectedClass.section_name},
    roll_no = ${body.roll_no || null},
    student_phone = ${body.student_phone ? normalizePhone(body.student_phone) : null},
    student_email = ${body.student_email || null},
    guardian_name = ${body.parent1_name || null},
    guardian_phone = ${body.parent1_phone ? normalizePhone(body.parent1_phone) : null},
    guardian_email = ${body.parent1_email || null}
  WHERE admission_no = ${admission_no}
  RETURNING student_id
`;

    if (result.length === 0) return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    return NextResponse.json({ success: true, message: "Student updated successfully" });
  } catch (error) {
    console.error('🔥 Error updating student:', error.message);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}

// ============================================================================
// DELETE /api/students
// ============================================================================

export async function DELETE(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    const result = await sql`
      UPDATE student_master
      SET record_status = 'Deleted', is_active = false
      WHERE admission_no = ${id} RETURNING *
    `;
    if (result.length === 0) return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting student:', error);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}