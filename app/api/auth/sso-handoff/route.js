
import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';

export async function POST(request) {
  try {
    const JWT_SECRET = process.env.JWT_SECRET;

    if (!JWT_SECRET) {
      return NextResponse.json(
        { error: 'JWT_SECRET is not configured' },
        { status: 500 }
      );
    }

    // Allow requests only from the Login Portal
    const origin = request.headers.get('origin');
    const portalUrl = process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL;

    if (!origin || !portalUrl || origin !== new URL(portalUrl).origin) {
      return NextResponse.json(
        { error: 'Invalid request origin' },
        { status: 403 }
      );
    }

    // Read JWT from POST body
    const formData = await request.formData();
    const token = formData.get('token');

    if (typeof token !== 'string' || !token) {
      return NextResponse.json(
        { error: 'Token is required' },
        { status: 400 }
      );
    }

    // Verify JWT signature, expiry and role
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.role !== 'admin') {
      return NextResponse.json(
        { error: 'Admin access only' },
        { status: 403 }
      );
    }

    // Set secure HttpOnly cookie
    const response = NextResponse.redirect(
      new URL('/admin/students', request.url),
      303
    );

    response.cookies.set('admin_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24,
    });

    return response;

  } catch (error) {
    console.error('SSO handoff error:', error);

    return NextResponse.json(
      { error: 'Invalid or expired token' },
      { status: 401 }
    );
  }
}
