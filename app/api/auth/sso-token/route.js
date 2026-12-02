
import { NextResponse } from 'next/server';
import { sql } from '../../../../lib/db';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;
const SSO_SECRET = process.env.SGS_SSO_SECRET;

export async function POST(request) {
  if (!JWT_SECRET || !SSO_SECRET) {
    console.error('SSO secrets are not configured');
    return NextResponse.json(
      { error: 'SSO is not configured' },
      { status: 500 }
    );
  }

  if (request.headers.get('x-sso-secret') !== SSO_SECRET) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();

    const email = body.email?.trim()?.toLowerCase() || null;
    const phone = body.phone?.trim() || null;

    // This endpoint is exclusively for School Admin login.
    if (body.role !== 'School Admin') {
      return NextResponse.json(
        { error: 'Invalid dashboard role' },
        { status: 403 }
      );
    }

    if (!email && !phone) {
      return NextResponse.json(
        { error: 'Email or phone required' },
        { status: 400 }
      );
    }

    // Verify the actual database role.
    const users = await sql`
      SELECT
        u.user_id,
        u.login_id,
        u.email_id,
        u.full_name,
        u.role_id,
        u.school_id,
        r.role_name
      FROM public.sgs_users_masters u
      INNER JOIN public.sgs_role_response r
        ON u.role_id = r.role_id
      WHERE
        (
          (
            ${email}::text IS NOT NULL
            AND (
              LOWER(u.email_id) = ${email}
              OR LOWER(u.login_id) = ${email}
            )
          )
          OR
          (
            ${phone}::text IS NOT NULL
            AND u.mobile_no = ${phone}
          )
        )
        AND u.is_active = true
        AND LOWER(r.role_name) = 'admin'
        AND LOWER(r.record_status) = 'active'
      LIMIT 1
    `;

    if (users.length === 0) {
      return NextResponse.json(
        { error: 'Admin user not found, inactive, or unauthorized' },
        { status: 403 }
      );
    }

    const user = users[0];

    const token = jwt.sign(
      {
        userId: user.user_id,
        email: user.email_id,
        login_id: user.login_id,
        full_name: user.full_name,
        role: user.role_name.toLowerCase(),
        role_id: user.role_id,
        school_id: user.school_id,
      },
      JWT_SECRET,
     { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );

    return NextResponse.json({
      access_token: token,
      token,
    });

  } catch (error) {
    console.error('SSO token error:', error);

    return NextResponse.json(
      { error: 'Failed to issue token' },
      { status: 500 }
    );
  }
}
