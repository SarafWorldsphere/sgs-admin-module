import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { sql } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

function getAdmin(request) {
  const user = verifyAdminToken(request);

  // ఈ entry create చేయగలిగేది Admin మాత్రమే
  if (!user || String(user.role).toLowerCase() !== 'admin') {
    return null;
  }

  return user;
}

// GET: Admin / Headmaster role IDs
export async function GET(request) {
  const admin = getAdmin(request);

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const roles = await sql`
      SELECT role_id, role_name
      FROM sgs_role_response
      WHERE LOWER(TRIM(role_name)) IN (
        'admin',
        'headmaster',
        'head master',
        'head_master'
      )
      AND LOWER(record_status) = 'active'
      ORDER BY role_name
    `;

    return NextResponse.json({ roles });
  } catch (error) {
    console.error('User access roles error:', error);
    return NextResponse.json(
      { error: 'Unable to load roles' },
      { status: 500 }
    );
  }
}

// POST: Create Admin / Headmaster entry
export async function POST(request) {
  const admin = getAdmin(request);

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await request.json();

    const fullName = String(body.full_name || '').trim();
    const email = String(body.email_id || '').trim().toLowerCase();
    const mobile = String(body.mobile_no || '').trim();
    const password = String(body.password || '');
    const roleId = String(body.role_id || '').trim();

    if (!fullName || !email || !roleId || !password) {
      return NextResponse.json(
        { error: 'Name, Email, Role and Initial Password are required' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Enter a valid email address' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters' },
        { status: 400 }
      );
    }

    // Only allow role IDs belonging to Admin / Headmaster
    const validRole = await sql`
      SELECT role_id
      FROM sgs_role_response
      WHERE role_id = ${roleId}
        AND LOWER(TRIM(role_name)) IN (
          'admin',
          'headmaster',
          'head master',
          'head_master'
        )
        AND LOWER(record_status) = 'active'
      LIMIT 1
    `;

    if (validRole.length === 0) {
      return NextResponse.json(
        { error: 'Invalid Admin / Headmaster role' },
        { status: 400 }
      );
    }

    const duplicate = await sql`
      SELECT user_id
      FROM sgs_users_masters
      WHERE LOWER(login_id) = ${email}
         OR LOWER(COALESCE(email_id, '')) = ${email}
      LIMIT 1
    `;

    if (duplicate.length > 0) {
      return NextResponse.json(
        { error: 'This email is already registered' },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const created = await sql`
      INSERT INTO sgs_users_masters (
        login_id,
        password_hash,
        full_name,
        email_id,
        mobile_no,
        role_id,
        school_id,
        is_active,
        record_status,
        created_user_id
      )
      VALUES (
        ${email},
        ${passwordHash},
        ${fullName},
        ${email},
        ${mobile || null},
        ${roleId},
        ${admin.school_id || null},
        true,
        'Active',
        ${String(admin.userId || admin.sub || '')}
      )
      RETURNING user_id, full_name, email_id
    `;

    return NextResponse.json({
      success: true,
      message: 'User entry created successfully',
      user: created[0]
    });
  } catch (error) {
    console.error('Create user access error:', error);
    return NextResponse.json(
      { error: 'Unable to create user entry' },
      { status: 500 }
    );
  }
}