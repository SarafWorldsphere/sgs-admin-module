import { NextResponse } from 'next/server';
import { sql } from '../../../../lib/db';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;
const SSO_SECRET = process.env.SGS_SSO_SECRET;

export async function POST(request) {
  if (!JWT_SECRET || !SSO_SECRET) {
    console.error('sso-token: JWT_SECRET or SGS_SSO_SECRET is not configured');
    return NextResponse.json({ error: 'SSO is not configured' }, { status: 500 });
  }

  // The portal sends this header. Without checking it, anything that can reach
  // this port could mint an admin token for any address.
  if (request.headers.get('x-sso-secret') !== SSO_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : null;
    const phone = typeof body.phone === 'string' ? body.phone.trim() : null;

    if (!email && !phone) {
      return NextResponse.json({ error: 'Email or phone required' }, { status: 400 });
    }

    const phoneDigits = phone?.replace(/[\s\-().]/g, '') || '';
    const phoneCandidates = phoneDigits ? [phoneDigits] : [''];
    if (phoneDigits.length === 10) phoneCandidates.push(`+91${phoneDigits}`);
    if (phoneDigits.startsWith('91') && phoneDigits.length === 12) {
      phoneCandidates.push(phoneDigits.slice(2));
    }

    const users = await sql`
      SELECT u.user_id, u.login_id, u.email_id, u.full_name, u.role_id, u.school_id
      FROM sgs_users_masters u
      INNER JOIN sgs_role_response r ON u.role_id = r.role_id
      WHERE (
          LOWER(u.email_id) = ${email}
          OR LOWER(u.login_id) = ${email}
          OR REGEXP_REPLACE(COALESCE(u.mobile_no::text, ''), '[^0-9+]', '', 'g') = ANY(${phoneCandidates})
        )
        AND u.is_active = true
        AND LOWER(r.role_name) = 'admin'
        AND LOWER(r.record_status) = 'active'
      LIMIT 1
    `;

    if (users.length === 0) {
      return NextResponse.json({ error: 'User not found or inactive' }, { status: 403 });
    }

    const user = users[0];
    
    const token = jwt.sign(
      {
        userId: user.user_id,
        sub: String(user.user_id),
        email: user.email_id,
        login_id: user.login_id,
        full_name: user.full_name,
        role: 'admin',
        role_id: user.role_id,
        school_id: user.school_id,
      },
      JWT_SECRET,
      { expiresIn: '1d' }
    );

    return NextResponse.json({ access_token: token, token });
  } catch (error) {
    // The detail goes to the log, not the response: this endpoint mints
    // credentials and should not describe its database to a caller.
    console.error('SSO token error:', error);
    return NextResponse.json({ error: 'Failed to issue token' }, { status: 500 });
  }
}