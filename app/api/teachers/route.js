import { NextResponse } from 'next/server';
import { sql } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// ---- Helpers -----------------------------------------------------------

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

function toBigintOrNull(value) {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (str === '') return null;
  if (!/^\d+$/.test(str)) return null;
  return parseInt(str, 10);
}

function isGmailEmail(email) {
  if (!email || !String(email).trim()) return true;
  return /^[^\s@]+@gmail\.com$/i.test(String(email).trim());
}

function friendlyDbError(error) {
  const msg = String(error?.message || '');
  const code = error?.code;

  if (code === '23505' || /duplicate key/i.test(msg)) {
    if (msg.includes('teacher_master_tenant_email_idx')) return 'This email is already registered to another teacher.';
    if (msg.includes('teacher_master_tenant_code_idx')) return 'This teacher code already exists.';
    return 'A duplicate record was detected. Please check the values and try again.';
  }

  if (code === '23503' || /foreign key/i.test(msg)) {
    if (msg.includes('class_id')) return 'One of the selected classes does not exist.';
    return 'A referenced record does not exist.';
  }

  return 'Something went wrong while saving. Please try again or contact support.';
}

// ============================================================================
// GET /api/teachers
// ============================================================================

export async function GET(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const teachers = await sql`
      SELECT 
        t.teacher_id, 
        t.teacher_code,
        t.full_name, 
        t.email_id, 
        t.phone, 
        t.subject_name, 
        t.class_id, 
        t.section_1, 
        t.section_2, 
        t.role, 
        t.is_active
      FROM teacher_master t
      ORDER BY t.teacher_code
    `;

    // Map DB snake_case columns to what the frontend expects
    const normalized = teachers.map(t => ({
      ...t,
      id: t.teacher_code || t.teacher_id,
      name: t.full_name,
      email: t.email_id,
      contact: t.phone,
      status: t.is_active ? 'Active' : 'Inactive',
      // Reconstruct the "assignments" array from the flat columns
      assignments: t.class_id ? [{
        class_id: t.class_id,
        section: t.section_1 || '',
        subjects: t.subject_name ? [t.subject_name] : [],
        is_class_teacher: false
      }] : [],
    }));

    return NextResponse.json(normalized);
  } catch (error) {
    console.error('🔥 Error fetching teachers:', error.message);
    return NextResponse.json([], { status: 200 });
  }
}

// ============================================================================
// POST /api/teachers
// ============================================================================

export async function POST(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const body = await request.json();
    
    // Fallback mappings to catch whatever the frontend sends
    const teacherCode = body.teacher_code || body.teacher_id || body.id;
    const name = body.name || body.full_name;
    const email = body.email || body.email_id;
    const phone = body.contact || body.phone;
    const subject = body.subject || body.subject_name;
    const classId = body.class_id;
    const section1 = body.section_1 || body.section;
    const role = body.role || 'Teacher';
    const status = body.status;

    if (!teacherCode || !name || !email) {
      return NextResponse.json({ 
        error: 'Teacher Code, Name, and Email are required' 
      }, { status: 400 });
    }

    if (!isGmailEmail(email)) {
      return NextResponse.json({ error: 'Teacher email must be a @gmail.com address.' }, { status: 400 });
    }

    const normalizedPhone = normalizePhone(phone);
    const classIdValue = toBigintOrNull(classId);

    const result = await sql`
      INSERT INTO teacher_master (
        teacher_code, full_name, subject_name, class_id, 
        section_1, section_2, role, phone, email_id, is_active
      ) VALUES (
        ${teacherCode}, ${name}, ${subject || null}, ${classIdValue},
        ${section1 || null}, ${null}, ${role}, 
        ${normalizedPhone}, ${email}, ${status === 'Active' || status === true || status === undefined}
      ) RETURNING *
    `;

    return NextResponse.json({ success: true, teacher: result[0] }, { status: 201 });
  } catch (error) {
    console.error('🔥 Error adding teacher:', error.message);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}

// ============================================================================
// PUT /api/teachers
// ============================================================================

export async function PUT(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const body = await request.json();
    const teacherCode = body.teacher_code || body.teacher_id || body.id;
    const status = body.status;

    if (!teacherCode) return NextResponse.json({ error: 'Teacher ID is required' }, { status: 400 });

    // Status Toggle
    if (status !== undefined && !body.name) {
      const newStatus = status === 'Active';
      const result = await sql`
        UPDATE teacher_master
        SET is_active = ${newStatus}
        WHERE teacher_code = ${teacherCode} OR teacher_id::text = ${teacherCode}
        RETURNING *
      `;
      if (result.length === 0) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });
      return NextResponse.json({ success: true, teacher: result[0] });
    }

    // Full Update
    const name = body.name || body.full_name;
    const email = body.email || body.email_id;
    const phone = body.contact || body.phone;
    const subject = body.subject || body.subject_name;
    const classId = body.class_id;
    const section1 = body.section_1 || body.section;
    const role = body.role || 'Teacher';

    if (!isGmailEmail(email)) {
      return NextResponse.json({ error: 'Teacher email must be a @gmail.com address.' }, { status: 400 });
    }

    const normalizedPhone = normalizePhone(phone);
    const classIdValue = toBigintOrNull(classId);

    const result = await sql`
      UPDATE teacher_master SET
        full_name = ${name},
        subject_name = ${subject || null},
        class_id = ${classIdValue},
        section_1 = ${section1 || null},
        role = ${role},
        phone = ${normalizedPhone},
        email_id = ${email},
        is_active = ${status === 'Active' || status === true || status === undefined}
      WHERE teacher_code = ${teacherCode} OR teacher_id::text = ${teacherCode}
      RETURNING *
    `;

    if (result.length === 0) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });

    return NextResponse.json({ success: true, teacher: result[0] });
  } catch (error) {
    console.error('🔥 Error updating teacher:', error.message);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}

// ============================================================================
// DELETE /api/teachers
// ============================================================================

export async function DELETE(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return NextResponse.json({ error: auth.error }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    // Soft delete: just set is_active to false
    const result = await sql`
      UPDATE teacher_master
      SET is_active = false
      WHERE teacher_code = ${id} OR teacher_id::text = ${id}
      RETURNING *
    `;
    if (result.length === 0) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('🔥 Error deleting teacher:', error.message);
    return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  }
}