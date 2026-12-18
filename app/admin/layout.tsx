import { cookies } from 'next/headers';
import jwt from 'jsonwebtoken';
import { getTenantName } from '../../lib/getTenant';
import AdminLayoutClient from './AdminLayoutClient';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const tenant = await getTenantName();

  let adminName = 'Admin';

  const cookieStore = await cookies();
  const adminToken = cookieStore.get('admin_token')?.value;

  if (adminToken) {
    try {
      // Middleware already verifies this token.
      // Read the name from the verified token payload.
      const decoded = jwt.decode(adminToken);

      if (
        decoded &&
        typeof decoded === 'object' &&
        typeof decoded.name === 'string' &&
        decoded.name.trim()
      ) {
        adminName = decoded.name.trim();
      }
    } catch (error) {
      console.error('Unable to read admin name:', error);
    }
  }

  return (
    <AdminLayoutClient
      tenant={tenant}
      adminName={adminName}
    >
      {children}
    </AdminLayoutClient>
  );
}