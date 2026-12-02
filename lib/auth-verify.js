
import jwt from 'jsonwebtoken';

export async function verifyAdminToken(request) {
  try {
    const JWT_SECRET = process.env.JWT_SECRET;

    if (!JWT_SECRET) {
      console.error('JWT_SECRET is not configured');
      return null;
    }

    // First read JWT from HttpOnly cookie
    let token = request.cookies?.get('admin_token')?.value;

    // Fallback: support existing Bearer token requests
    if (!token) {
      const authHeader = request.headers.get('authorization');

      if (authHeader?.startsWith('Bearer ')) {
        token = authHeader.slice(7).trim();
      }
    }

    if (!token) {
      return null;
    }

    const decoded = jwt.verify(token, JWT_SECRET);

    // Only Admin tokens are allowed
    if (decoded.role !== 'admin') {
      return null;
    }

    return decoded;

  } catch (error) {
    console.error('Token verification failed:', error.message);
    return null;
  }
}
