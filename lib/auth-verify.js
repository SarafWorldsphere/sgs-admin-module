
import jwt from 'jsonwebtoken';

const ADMIN_ROLES = new Set([
  'admin',
  'school admin',
  'super admin',
]);

export function verifyAdminToken(request) {
  const secret = process.env.AUTH_SECRET;
  const algorithm = process.env.JWT_ALGORITHM;

  // Admin SSO tokens are issued with HS256.
  if (!secret || algorithm !== 'HS256') {
    return {
      valid: false,
      error: 'JWT authentication is not configured',
    };
  }

  const authHeader = request.headers.get('authorization');
  const cookieToken = request.cookies.get('admin_token')?.value;

  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  const token = cookieToken || bearerToken;

  if (!token) {
    return { valid: false, error: 'No token provided' };
  }

  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
    });

    if (typeof decoded.exp !== 'number') {
      return { valid: false, error: 'Token expiry is missing' };
    }

    const role = String(decoded.role || '').trim().toLowerCase();

    if (!ADMIN_ROLES.has(role)) {
      return { valid: false, error: 'Insufficient permissions' };
    }

    if (!decoded.tenant_id) {
      return { valid: false, error: 'Tenant ID missing in token' };
    }

    return { valid: true, user: decoded };
  } catch (error) {
    return {
      valid: false,
      error: 'Invalid or expired token',
    };
  }
}
