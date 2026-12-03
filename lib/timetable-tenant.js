import { sql } from './db';
import { verifyAdminToken } from './auth-verify';

const ADMIN_ROLES = new Set(['admin', 'school admin', 'super admin']);

export async function getAuthenticatedTenantId(request) {
  const auth = verifyAdminToken(request);
  if (!auth.valid) return { error: auth.error, status: 401 };

  const role = String(auth.user?.role || '').trim().toLowerCase();
  if (!ADMIN_ROLES.has(role)) return { error: 'Insufficient permissions', status: 403 };

  const tokenTenantId = String(auth.user?.tenant_id || '');
  if (!tokenTenantId) return { error: 'Admin token does not contain a tenant_id', status: 401 };

  const rows = await sql`SELECT platform.current_tenant_id()::text AS tenant_id`;
  const tenantId = String(rows[0]?.tenant_id || '');
  if (!tenantId) throw new Error('Could not resolve the current school tenant.');
  if (tenantId.toLowerCase() !== tokenTenantId.toLowerCase()) {
    return { error: 'Admin session does not belong to this school', status: 403 };
  }

  return { tenantId };
}

export async function requireTenantColumn(tableName) {
  const rows = await sql`
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = ${tableName}
      AND column_name = 'tenant_id'
    LIMIT 1
  `;

  if (rows.length === 0) {
    const error = new Error(`public.${tableName} is missing tenant_id; refusing an unscoped timetable operation.`);
    error.code = 'TENANT_COLUMN_MISSING';
    throw error;
  }
}

export function tenantErrorResponse(error) {
  if (error?.code === 'TENANT_COLUMN_MISSING') {
    return { status: 503, message: error.message };
  }
  return null;
}
