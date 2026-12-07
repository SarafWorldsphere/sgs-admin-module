
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { sql } from '../../../lib/db';
import { verifyAdminToken } from '../../../lib/auth-verify';

// Preserve existing authorization: only Admin can manage these entries.
function getAdmin(request) {
  const user = verifyAdminToken(request);

  if (!user || String(user.role || '').toLowerCase() !== 'admin') {
    return null;
  }

  return user;
}

// GET: Admin / Headmaster roles and all their users.
export async function GET(request) {
  const admin = getAdmin(request);

  if (!admin) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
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

    let users;

    if (
      admin.school_id !== undefined &&
      admin.school_id !== null &&
      admin.school_id !== ''
    ) {
      users = await sql`
        SELECT
          u.user_id,
          u.full_name,
          u.login_id,
          u.email_id,
          u.mobile_no,
          u.role_id,
          r.role_name,
          COALESCE(u.is_active, false) AS is_active
        FROM sgs_users_masters u
        INNER JOIN sgs_role_response r
          ON r.role_id = u.role_id
        WHERE LOWER(TRIM(r.role_name)) IN (
          'admin',
          'headmaster',
          'head master',
          'head_master'
        )
        AND COALESCE(LOWER(u.record_status), 'active') <> 'deleted'
        AND u.school_id = ${admin.school_id}
        ORDER BY u.full_name ASC
      `;
    } else {
      users = await sql`
        SELECT
          u.user_id,
          u.full_name,
          u.login_id,
          u.email_id,
          u.mobile_no,
          u.role_id,
          r.role_name,
          COALESCE(u.is_active, false) AS is_active
        FROM sgs_users_masters u
        INNER JOIN sgs_role_response r
          ON r.role_id = u.role_id
        WHERE LOWER(TRIM(r.role_name)) IN (
          'admin',
          'headmaster',
          'head master',
          'head_master'
        )
        AND COALESCE(LOWER(u.record_status), 'active') <> 'deleted'
        ORDER BY u.full_name ASC
      `;
    }

    return NextResponse.json({
      roles,
      users,
    });

  } catch (error) {
    console.error('User access GET error:', error);

    return NextResponse.json(
      { error: 'Unable to load Admin / Headmaster users' },
      { status: 500 }
    );
  }
}

// POST: Create Admin / Headmaster.
// Password is generated and bcrypt-hashed in the backend.
export async function POST(request) {
  const admin = getAdmin(request);

  if (!admin) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    const fullName = String(body.full_name || '').trim();
    const email = String(body.email_id || '').trim().toLowerCase();
    const mobile = String(body.mobile_no || '').trim();
    const roleId = String(body.role_id || '').trim();

    if (!fullName || !email || !roleId) {
      return NextResponse.json(
        { error: 'Name, Email and Role are required' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Enter a valid email address' },
        { status: 400 }
      );
    }

    // Only allow Admin / Headmaster roles.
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

    // Check duplicate email/login.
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

    // Generate a secure random password on the backend.
    // Only its bcrypt hash is stored in the database.
    const generatedPassword = randomBytes(32).toString('hex');

    const passwordHash = await bcrypt.hash(
      generatedPassword,
      12
    );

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
      RETURNING
        user_id,
        full_name,
        email_id,
        mobile_no,
        role_id
    `;

    return NextResponse.json({
      success: true,
      message: 'Admin / Headmaster user created successfully.',
      user: created[0],
    });

  } catch (error) {
    console.error('Create user access error:', error);

    return NextResponse.json(
      { error: 'Unable to create user entry' },
      { status: 500 }
    );
  }
}

// PATCH: Edit user details OR activate/deactivate.
// Existing password is never changed here.
export async function PATCH(request) {
  const admin = getAdmin(request);

  if (!admin) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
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

    // EDIT USER DETAILS
    if (body.action === 'update_details') {
      const fullName = String(body.full_name || '').trim();
      const email = String(body.email_id || '').trim().toLowerCase();
      const mobile = String(body.mobile_no || '').trim();
      const roleId = String(body.role_id || '').trim();

      if (!fullName || !email || !roleId) {
        return NextResponse.json(
          { error: 'Name, Email and Role are required' },
          { status: 400 }
        );
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { error: 'Enter a valid email address' },
          { status: 400 }
        );
      }

      // Validate selected role.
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

      // Prevent duplicate email, excluding current user.
      const duplicate = await sql`
        SELECT user_id
        FROM sgs_users_masters
        WHERE (
          LOWER(login_id) = ${email}
          OR LOWER(COALESCE(email_id, '')) = ${email}
        )
        AND user_id <> ${userId}
        LIMIT 1
      `;

      if (duplicate.length > 0) {
        return NextResponse.json(
          { error: 'This email is already used by another user' },
          { status: 409 }
        );
      }

      let updated;

      if (
        admin.school_id !== undefined &&
        admin.school_id !== null &&
        admin.school_id !== ''
      ) {
        updated = await sql`
          UPDATE sgs_users_masters AS u
          SET
            full_name = ${fullName},
            login_id = ${email},
            email_id = ${email},
            mobile_no = ${mobile || null},
            role_id = ${roleId}
          WHERE u.user_id = ${userId}
            AND u.school_id = ${admin.school_id}
            AND EXISTS (
              SELECT 1
              FROM sgs_role_response r
              WHERE r.role_id = u.role_id
                AND LOWER(TRIM(r.role_name)) IN (
                  'admin',
                  'headmaster',
                  'head master',
                  'head_master'
                )
            )
          RETURNING
            u.user_id,
            u.full_name,
            u.email_id,
            u.mobile_no,
            u.role_id
        `;
      } else {
        updated = await sql`
          UPDATE sgs_users_masters AS u
          SET
            full_name = ${fullName},
            login_id = ${email},
            email_id = ${email},
            mobile_no = ${mobile || null},
            role_id = ${roleId}
          WHERE u.user_id = ${userId}
            AND EXISTS (
              SELECT 1
              FROM sgs_role_response r
              WHERE r.role_id = u.role_id
                AND LOWER(TRIM(r.role_name)) IN (
                  'admin',
                  'headmaster',
                  'head master',
                  'head_master'
                )
            )
          RETURNING
            u.user_id,
            u.full_name,
            u.email_id,
            u.mobile_no,
            u.role_id
        `;
      }

      if (updated.length === 0) {
        return NextResponse.json(
          { error: 'Admin / Headmaster user not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'User details updated successfully.',
        user: updated[0],
      });
    }

    // ACTIVATE / DEACTIVATE USER
    if (
      body.action !== 'update_status' ||
      typeof body.is_active !== 'boolean'
    ) {
      return NextResponse.json(
        {
          error: 'A valid update action and account status are required',
        },
        { status: 400 }
      );
    }

    let updated;

    if (
      admin.school_id !== undefined &&
      admin.school_id !== null &&
      admin.school_id !== ''
    ) {
      updated = await sql`
        UPDATE sgs_users_masters AS u
        SET
          is_active = ${body.is_active},
          record_status = ${body.is_active ? 'Active' : 'Inactive'}
        WHERE u.user_id = ${userId}
          AND u.school_id = ${admin.school_id}
          AND EXISTS (
            SELECT 1
            FROM sgs_role_response r
            WHERE r.role_id = u.role_id
              AND LOWER(TRIM(r.role_name)) IN (
                'admin',
                'headmaster',
                'head master',
                'head_master'
              )
          )
        RETURNING
          u.user_id,
          u.full_name,
          u.is_active
      `;
    } else {
      updated = await sql`
        UPDATE sgs_users_masters AS u
        SET
          is_active = ${body.is_active},
          record_status = ${body.is_active ? 'Active' : 'Inactive'}
        WHERE u.user_id = ${userId}
          AND EXISTS (
            SELECT 1
            FROM sgs_role_response r
            WHERE r.role_id = u.role_id
              AND LOWER(TRIM(r.role_name)) IN (
                'admin',
                'headmaster',
                'head master',
                'head_master'
              )
          )
        RETURNING
          u.user_id,
          u.full_name,
          u.is_active
      `;
    }

    if (updated.length === 0) {
      return NextResponse.json(
        { error: 'Admin / Headmaster user not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `User ${
        body.is_active ? 'activated' : 'deactivated'
      } successfully.`,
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
