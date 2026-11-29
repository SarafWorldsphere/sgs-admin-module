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
  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }
  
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
        c.class_name
      FROM student_master s
      LEFT JOIN class_master c ON c.class_id = s.class_id AND c.tenant_id = s.tenant_id
      WHERE s.record_status IS NOT NULL
      ORDER BY s.admission_no
    `;
    
    // Map empty parent fields so the frontend doesn't crash, using guardian as fallback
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
  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    
    const studentResult = await sql`
      INSERT INTO student_master (
        admission_no, full_name, class_id, section, roll_no, 
        student_phone, student_email, 
        guardian_name, guardian_phone, guardian_email,
        record_status, is_active
      ) VALUES (
        ${body.admission_no}, ${body.full_name}, ${body.class_id}, ${body.section}, ${body.roll_no},
        ${body.student_phone || null}, ${body.student_email || null}, 
        ${body.guardian_name || null}, ${body.guardian_phone || null}, ${body.guardian_email || null},
        'Active', true
      ) RETURNING student_id
    `;
    
    return NextResponse.json({ success: true, message: "Student added successfully", id: studentResult[0].student_id });
  } catch (error) {
    console.error('🔥 Error adding student:', error.message);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}

// ============================================================================
// PUT /api/students
// ============================================================================

export async function PUT(request) {
  // ✅ Verify token first
  const auth = verifyAdminToken(request);
  if (!auth.valid) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { admission_no, status } = body;

    if (!admission_no) {
      return NextResponse.json({ error: 'Student ID is required' }, { status: 400 });
    }

    // STATUS-ONLY TOGGLE — keeps is_active and record_status in sync
    if (status !== undefined && !body.full_name) {
      const newStatus = status === 'Active' ? 'Active' : 'Inactive';
      const newIsActive = newStatus === 'Active';
      const result = await sql`
        UPDATE student_master
        SET record_status = ${newStatus},
            is_active = ${newIsActive}
        WHERE admission_no = ${admission_no}
        RETURNING *
      `;
      if (result.length === 0) {
        return NextResponse.json({ error: 'Student not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, student: result[0] });
    }

    // FULL UPDATE (Uses ONLY the columns that exist in the new Saraswati schema)
    const {
      full_name, class_id, section, roll_no,
      student_phone, student_email,
      guardian_name, guardian_phone, guardian_email,
    } = body;

    // Validate Email
    if (student_email && !isGmailEmail(student_email)) {
      return NextResponse.json({ error: 'Student email must be a valid email address.' }, { status: 400 });
    }
    if (guardian_email && !isGmailEmail(guardian_email)) {
      return NextResponse.json({ error: 'Guardian email must be a valid email address.' }, { status: 400 });
    }

    const result = await sql`
      UPDATE student_master SET
        full_name = ${full_name},
        class_id = ${class_id || null},
        section = ${section || null},
        roll_no = ${roll_no || null},
        student_phone = ${student_phone ? normalizePhone(student_phone) : null},
        student_email = ${student_email || null},
        guardian_name = ${guardian_name || null},
        guardian_phone = ${guardian_phone ? normalizePhone(guardian_phone) : null},
        guardian_email = ${guardian_email || null}
      WHERE admission_no = ${admission_no}
      RETURNING student_id
    `;

    if (result.length === 0) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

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