import jwt from 'jsonwebtoken';

export function verifyAdminToken(request) {
  try {
    const authHeader = request.headers.get('authorization');
    
    if (!authHeader) {
      console.log('❌ Auth Failed: No header');
      return null;
    }

    // Safely extract token
    const token = authHeader.startsWith('Bearer ') 
      ? authHeader.slice(7) 
      : authHeader;

    // Verify using the secret
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded || !['admin', 'super_admin'].includes(decoded.role)) {
      return null;
    }

    return decoded;
  } catch (error) {
    console.log('❌ Token verification failed:', error.message);
    return null;
  }
}