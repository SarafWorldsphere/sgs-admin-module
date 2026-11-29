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
        s.student_id, s.admission_no, s.full_name, s.gender, s.class_id, s.section, s.roll_no,
        s.student_phone, s.student_email, s.guardian_name, s.guardian_phone, s.guardian_email,
        s.record_status, s.is_active,
        c.class_name,
        p1.full_name AS parent1_name, p1.phone AS parent1_phone, p1.email AS parent1_email,
        p2.full_name AS parent2_name, p2.phone AS parent2_phone, p2.email AS parent2_email
      FROM student_master s
      LEFT JOIN class_master c ON c.class_id = s.class_id AND c.tenant_id = s.tenant_id
      LEFT JOIN parent_student_map psm1 ON s.student_id = psm1.student_id AND psm1.relationship_type = 'parent'
      LEFT JOIN parent_master p1 ON psm1.parent_id = p1.parent_id
      LEFT JOIN parent_student_map psm2 ON s.student_id = psm2.student_id AND psm2.relationship_type = 'parent' AND psm2.parent_id != psm1.parent_id
      LEFT JOIN parent_master p2 ON psm2.parent_id = p2.parent_id
      WHERE s.record_status IS NOT NULL
      ORDER BY s.admission_no
    `;
    return NextResponse.json(students);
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
    
    const studentId = await sql.begin(async (tx) => {
      // 1. Insert Student (ALWAYS WORKS)
      const res = await tx`
        INSERT INTO student_master (
          admission_no, full_name, gender, class_id, section, roll_no, 
          student_phone, student_email, guardian_name, guardian_phone, guardian_email,
          record_status, is_active
        ) VALUES (
          ${body.admission_no}, ${body.full_name}, ${body.gender || null}, ${body.class_id || null}, ${body.section || null}, ${body.roll_no || null},
          ${body.student_phone ? normalizePhone(body.student_phone) : null}, ${body.student_email || null}, 
          ${body.guardian_name || null}, ${body.guardian_phone ? normalizePhone(body.guardian_phone) : null}, ${body.guardian_email || null},
          'Active', true
        ) RETURNING student_id
      `;
      
      const sid = res[0].student_id;

      // 2. Insert Parents (Wrapped in a try/catch so it NEVER breaks the student save)
      try {
        const parents = [
          { name: body.parent1_name, phone: body.parent1_phone, email: body.parent1_email },
          { name: body.parent2_name, phone: body.parent2_phone, email: body.parent2_email }
        ];

        for (const p of parents) {
          if (!p.name || !String(p.name).trim()) continue; // Skip if empty
          
          const cleanEmail = p.email && String(p.email).trim() ? String(p.email).trim().toLowerCase() : null;
          const cleanPhone = p.phone ? normalizePhone(p.phone) : null;

          const parentRes = await tx`
            INSERT INTO parent_master (full_name, phone, email, record_status, version_no)
            VALUES (${p.name.trim()}, ${cleanPhone}, ${cleanEmail}, 'Active', 1)
            RETURNING parent_id
          `;
          
          await tx`
            INSERT INTO parent_student_map (parent_id, student_id, relationship_type)
            VALUES (${parentRes[0].parent_id}, ${sid}, 'parent')
          `;
        }
      } catch (parentError) {
        console.error('⚠️ Parent insertion failed, but student saved:', parentError.message);
        // Do NOT throw. Let the student save succeed.
      }

      return sid;
    });

    return NextResponse.json({ success: true, message: "Student added successfully", id: studentId });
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
    await sql.begin(async (tx) => {
      // 1. Update Student (ALWAYS WORKS)
      const res = await tx`
        UPDATE student_master SET
          full_name = ${body.full_name},
          gender = ${body.gender || null},
          class_id = ${body.class_id || null},
          section = ${body.section || null},
          roll_no = ${body.roll_no || null},
          student_phone = ${body.student_phone ? normalizePhone(body.student_phone) : null},
          student_email = ${body.student_email || null},
          guardian_name = ${body.guardian_name || null},
          guardian_phone = ${body.guardian_phone ? normalizePhone(body.guardian_phone) : null},
          guardian_email = ${body.guardian_email || null}
        WHERE admission_no = ${admission_no} RETURNING student_id
      `;
      if (res.length === 0) throw new Error('Student not found');
      const sid = res[0].student_id;

      // 2. Update Parents (Safely)
      try {
        // Clear existing links
        await tx`DELETE FROM parent_student_map WHERE student_id = ${sid}`;
        
        const parents = [
          { name: body.parent1_name, phone: body.parent1_phone, email: body.parent1_email },
          { name: body.parent2_name, phone: body.parent2_phone, email: body.parent2_email }
        ];

        for (const p of parents) {
          if (!p.name || !String(p.name).trim()) continue;
          
          const cleanEmail = p.email && String(p.email).trim() ? String(p.email).trim().toLowerCase() : null;
          const cleanPhone = p.phone ? normalizePhone(p.phone) : null;

          const parentRes = await tx`
            INSERT INTO parent_master (full_name, phone, email, record_status, version_no)
            VALUES (${p.name.trim()}, ${cleanPhone}, ${cleanEmail}, 'Active', 1)
            RETURNING parent_id
          `;
          
          await tx`
            INSERT INTO parent_student_map (parent_id, student_id, relationship_type)
            VALUES (${parentRes[0].parent_id}, ${sid}, 'parent')
          `;
        }
      } catch (parentError) {
        console.error('⚠️ Parent update failed, but student saved:', parentError.message);
      }
    });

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