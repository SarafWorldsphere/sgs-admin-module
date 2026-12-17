
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { sql } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

const ADMIN_ROLES = ['admin', 'school admin', 'super admin'];

const USER_ROLES = [
  'admin',
  'headmaster',
  'head master',
  'head_master',
];

function authorize(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid || !auth.user) {
    return { error: 'Unauthorized', status: 401 };
  }

  const user = auth.user;
  const role = String(user.role || '').trim().toLowerCase();
  const tenantId = String(user.tenant_id || '').trim();

  if (!ADMIN_ROLES.includes(role)) {
    return {
      error: 'Only Admin can manage Admin / HM users',
      status: 403,
    };
  }

  if (!tenantId) {
    return {
      error: 'Tenant information missing from login token',
      status: 403,
    };
  }

  return { user, tenantId };
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// GET: Fetch Admin / Headmaster roles and users.
export async function GET(request) {
  const auth = authorize(request);

  if (auth.error) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  try {
    const roles = await sql`
      SELECT role_id, role_name
      FROM public.roles
      WHERE tenant_id = ${auth.tenantId}
        AND LOWER(TRIM(role_name)) IN (
          'admin',
          'headmaster',
          'head master',
          'head_master'
        )
      ORDER BY role_name
    `;

    const users = await sql`
      SELECT
        u.user_id,
        u.full_name,
        u.login_id,
        u.email_id,
        u.mobile_no,
        u.role_id,
        r.role_name,
        COALESCE(u.is_active, false) AS is_active
      FROM public.users_masters u
      INNER JOIN public.roles r
        ON r.tenant_id = u.tenant_id
       AND r.role_id = u.role_id
      WHERE u.tenant_id = ${auth.tenantId}
        AND LOWER(TRIM(r.role_name)) IN (
          'admin',
          'headmaster',
          'head master',
          'head_master'
        )
        AND COALESCE(LOWER(u.record_status), 'active') <> 'deleted'
      ORDER BY u.full_name ASC
    `;

    return NextResponse.json({ roles, users });
  } catch (error) {
    console.error('User access GET error:', error);

    return NextResponse.json(
      { error: 'Unable to load Admin / Headmaster users' },
      { status: 500 }
    );
  }
}

// POST: Create Admin / Headmaster user.
export async function POST(request) {
  const auth = authorize(request);

  if (auth.error) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();

    const fullName = String(body.full_name || '').trim();
    const email = String(body.email_id || '').trim().toLowerCase();
    const mobile = String(body.mobile_no || '').trim();
    const roleId = String(body.role_id || '').trim();

    if (!fullName || !roleId || (!email && !mobile)) {
      return NextResponse.json(
        {
          error: 'Name, Role and either Email or Phone Number are required',
        },
        { status: 400 }
      );
    }

    if (email && !validEmail(email)) {
      return NextResponse.json(
        { error: 'Enter a valid email address' },
        { status: 400 }
      );
    }

    // Email is preferred as login ID when both are provided.
    // If email is absent, phone number becomes login ID.
    const loginId = email || mobile;

    const selectedRole = await sql`
      SELECT role_id, role_name
      FROM public.roles
      WHERE tenant_id = ${auth.tenantId}
        AND role_id = ${roleId}
        AND LOWER(TRIM(role_name)) IN (
          'admin',
          'headmaster',
          'head master',
          'head_master'
        )
      LIMIT 1
    `;

    if (selectedRole.length === 0) {
      return NextResponse.json(
        { error: 'Invalid Admin / Headmaster role' },
        { status: 400 }
      );
    }

    const duplicate = await sql`
      SELECT user_id
      FROM public.users_masters
      WHERE tenant_id = ${auth.tenantId}
        AND (
          (
            ${Boolean(email)}
            AND LOWER(COALESCE(email_id, '')) = ${email}
          )
          OR (
            ${Boolean(mobile)}
            AND COALESCE(mobile_no, '') = ${mobile}
          )
          OR LOWER(COALESCE(login_id, '')) = ${loginId.toLowerCase()}
        )
      LIMIT 1
    `;

    if (duplicate.length > 0) {
      return NextResponse.json(
        { error: 'Email or Phone Number is already registered' },
        { status: 409 }
      );
    }

    // Generate a random password. Only its bcrypt hash is stored.
    const generatedPassword = randomBytes(32).toString('hex');
    const passwordHash = await bcrypt.hash(generatedPassword, 12);

    const created = await sql`
      INSERT INTO public.users_masters (
        tenant_id,
        login_id,
        username,
        password_hash,
        full_name,
        email_id,
        mobile_no,
        role_id,
        role,
        is_active,
        record_status,
        created_datetime
      )
      VALUES (
        ${auth.tenantId},
        ${loginId},
        NULL,
        ${passwordHash},
        ${fullName},
        ${email || null},
        ${mobile || null},
        ${selectedRole[0].role_id},
        ${selectedRole[0].role_name},
        true,
        'Active',
        NOW()
      )
      RETURNING
        user_id,
        full_name,
        login_id,
        email_id,
        mobile_no,
        role_id,
        is_active
    `;

    return NextResponse.json(
      {
        success: true,
        message: 'Admin / Headmaster user created successfully.',
        user: {
          ...created[0],
          role_name: selectedRole[0].role_name,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('User access POST error:', error);

    return NextResponse.json(
      { error: 'Unable to create Admin / Headmaster user' },
      { status: 500 }
    );
  }
}

// PATCH: Edit user details or update account status.
export async function PATCH(request) {
  const auth = authorize(request);

  if (auth.error) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const userId = String(body.user_id || '').trim();

    if (!userId) {
      return NextResponse.json(
        { error: 'User ID is required' },
        { status: 400 }
      );
    }

    // Edit user details.
    if (body.action === 'update_details') {
      const fullName = String(body.full_name || '').trim();
      const email = String(body.email_id || '').trim().toLowerCase();
      const mobile = String(body.mobile_no || '').trim();
      const roleId = String(body.role_id || '').trim();

      if (!fullName || !roleId || (!email && !mobile)) {
        return NextResponse.json(
          {
            error: 'Name, Role and either Email or Phone Number are required',
          },
          { status: 400 }
        );
      }

      if (email && !validEmail(email)) {
        return NextResponse.json(
          { error: 'Enter a valid email address' },
          { status: 400 }
        );
      }

      const loginId = email || mobile;

      const selectedRole = await sql`
        SELECT role_id, role_name
        FROM public.roles
        WHERE tenant_id = ${auth.tenantId}
          AND role_id = ${roleId}
          AND LOWER(TRIM(role_name)) IN (
            'admin',
            'headmaster',
            'head master',
            'head_master'
          )
        LIMIT 1
      `;

      if (selectedRole.length === 0) {
        return NextResponse.json(
          { error: 'Invalid Admin / Headmaster role' },
          { status: 400 }
        );
      }

      const duplicate = await sql`
        SELECT user_id
        FROM public.users_masters
        WHERE tenant_id = ${auth.tenantId}
          AND user_id <> ${userId}
          AND (
            (
              ${Boolean(email)}
              AND LOWER(COALESCE(email_id, '')) = ${email}
            )
            OR (
              ${Boolean(mobile)}
              AND COALESCE(mobile_no, '') = ${mobile}
            )
            OR LOWER(COALESCE(login_id, '')) = ${loginId.toLowerCase()}
          )
        LIMIT 1
      `;

      if (duplicate.length > 0) {
        return NextResponse.json(
          { error: 'Email or Phone Number is already used by another user' },
          { status: 409 }
        );
      }

      const updated = await sql`
        UPDATE public.users_masters u
        SET
          full_name = ${fullName},
          login_id = ${loginId},
          email_id = ${email || null},
          mobile_no = ${mobile || null},
          role_id = ${selectedRole[0].role_id},
          role = ${selectedRole[0].role_name},
          modified_datetime = NOW()
        WHERE u.tenant_id = ${auth.tenantId}
          AND u.user_id = ${userId}
          AND EXISTS (
            SELECT 1
            FROM public.roles r
            WHERE r.tenant_id = u.tenant_id
              AND r.role_id = u.role_id
              AND LOWER(TRIM(r.role_name)) IN (
                'admin',
                'headmaster',
                'head master',
                'head_master'
              )
          )
        RETURNING
          user_id,
          full_name,
          login_id,
          email_id,
          mobile_no,
          role_id,
          is_active
      `;

      if (updated.length === 0) {
        return NextResponse.json(
          { error: 'Admin / Headmaster user not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'User details updated successfully.',
        user: {
          ...updated[0],
          role_name: selectedRole[0].role_name,
        },
      });
    }

    // Activate / Deactivate user.
    if (
      body.action !== 'update_status' ||
      typeof body.is_active !== 'boolean'
    ) {
      return NextResponse.json(
        { error: 'Invalid status update request' },
        { status: 400 }
      );
    }

    const updated = await sql`
      UPDATE public.users_masters u
      SET
        is_active = ${body.is_active},
        record_status = ${body.is_active ? 'Active' : 'Inactive'},
        modified_datetime = NOW()
      WHERE u.tenant_id = ${auth.tenantId}
        AND u.user_id = ${userId}
        AND EXISTS (
          SELECT 1
          FROM public.roles r
          WHERE r.tenant_id = u.tenant_id
            AND r.role_id = u.role_id
            AND LOWER(TRIM(r.role_name)) IN (
              'admin',
              'headmaster',
              'head master',
              'head_master'
            )
        )
      RETURNING user_id, full_name, is_active
    `;

    if (updated.length === 0) {
      return NextResponse.json(
        { error: 'Admin / Headmaster user not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `User ${body.is_active ? 'activated' : 'deactivated'} successfully.`,
      user: updated[0],
    });
  } catch (error) {
    console.error('User access PATCH error:', error);

    return NextResponse.json(
      { error: 'Unable to update user details/status' },
      { status: 500 }
    );
  }
}
