
import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const PUBLIC_PATHS = new Set(['/api/auth/sso-token']);

const ADMIN_ROLES = new Set([
  'admin',
  'school admin',
  'super admin',
]);

async function verifyToken(token) {
  const secret = process.env.AUTH_SECRET;
  const algorithm = process.env.JWT_ALGORITHM;
  const expiryMinutes = Number(
    process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES
  );

  if (
    !secret ||
    algorithm !== 'HS256' ||
    !Number.isInteger(expiryMinutes) ||
    expiryMinutes <= 0
  ) {
    throw new Error('JWT configuration is missing or invalid');
  }

  const secretKey = new TextEncoder().encode(secret);

  const { payload } = await jwtVerify(token, secretKey, {
    algorithms: [algorithm],
  });

  const role = String(payload.role || '').trim().toLowerCase();

  if (!ADMIN_ROLES.has(role)) {
    throw new Error('Insufficient permissions');
  }

  if (!payload.tenant_id) {
    throw new Error('Tenant ID missing in token');
  }

  if (
    typeof payload.exp !== 'number' ||
    payload.exp <= Math.floor(Date.now() / 1000)
  ) {
    throw new Error('Token expired or missing expiry');
  }

  return payload;
}

export async function middleware(request) {
  const { pathname, searchParams } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  const configuredPortal = process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL;
  const loginPortalUrl = configuredPortal
    ? new URL(configuredPortal)
    : new URL('/', request.url);

  const isApiRequest = pathname.startsWith('/api/');

  const urlToken = searchParams.get('token');

  // 1. Verify portal redirect token before saving the cookie.
  if (urlToken) {
    try {
      await verifyToken(urlToken);

      const cleanUrl = new URL(request.url);
      cleanUrl.searchParams.delete('token');

      const response = NextResponse.redirect(cleanUrl);

      response.cookies.set('admin_token', urlToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge:
          Number(process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES) * 60,
      });

      return response;
    } catch {
      const response = isApiRequest
        ? NextResponse.json(
            { error: 'Invalid or expired token' },
            { status: 401 }
          )
        : NextResponse.redirect(loginPortalUrl);

      response.cookies.delete('admin_token');
      return response;
    }
  }

  // 2. Read cookie or Bearer token.
  const cookieToken = request.cookies.get('admin_token')?.value;
  const authHeader = request.headers.get('authorization');

  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  const token = cookieToken || bearerToken;

  // 3. Reject missing token.
  if (!token) {
    if (isApiRequest) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    return NextResponse.redirect(loginPortalUrl);
  }

  // 4. Verify signature, expiry, role and tenant claim.
  try {
    await verifyToken(token);
    return NextResponse.next();
  } catch (error) {
    const response = isApiRequest
      ? NextResponse.json(
          { error: 'Invalid or expired token' },
          { status: 401 }
        )
      : NextResponse.redirect(loginPortalUrl);

    response.cookies.delete('admin_token');
    return response;
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:jpeg|jpg|png|svg|ico|webp|gif)$).*)',
  ],
};
