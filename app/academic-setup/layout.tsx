// app/academic-setup/layout.tsx

import { cookies } from 'next/headers';
import jwt from 'jsonwebtoken';
import AdminLayoutClient from '../admin/AdminLayoutClient';
import { getTenantName } from '../../lib/getTenant';

export default async function AcademicSetupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Fetch tenant details
  const tenant = await getTenantName();

  // Default name when JWT does not contain a name
  let adminName = 'Admin';

  // Read the existing admin token
  const cookieStore = await cookies();
  const adminToken = cookieStore.get('admin_token')?.value;

  // Extract the logged-in admin name from JWT
  if (adminToken && process.env.AUTH_SECRET) {
    try {
      const decoded = jwt.verify(
        adminToken,
        process.env.AUTH_SECRET
      );

      if (
        typeof decoded === 'object' &&
        decoded !== null &&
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