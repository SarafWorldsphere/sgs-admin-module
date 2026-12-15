import { NextResponse } from 'next/server';
import { verifyAdminToken } from '../../../../lib/auth-verify';
import { sql } from '../../../../lib/db';

// GET /api/teachers/stats
//
// Total    = every teacher on this school's roll
// Active   = is_active = true
// Inactive = is_active = false or NULL
//
// teacher_master has no record_status — it is one of the tables that uses
// the boolean is_active instead, and the schema is not uniform about which.
// Filtering on it threw `column "record_status" does not exist`, so the
// counts on the Teachers screen came back as an error rather than numbers.
export async function GET(request) {
  const auth = verifyAdminToken(request);

  if (!auth.valid) {
    return NextResponse.json(
      { error: auth.error },
      {
        status: auth.error === 'Insufficient permissions' ? 403 : 401,
      }
    );
  }

  try {
    const rows = await sql`
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE is_active = true) as active,
        COUNT(*) FILTER (WHERE is_active = false OR is_active IS NULL) as inactive
      FROM teacher_master
    `;
    const stats = rows[0] || { total: 0, active: 0, inactive: 0 };
    return NextResponse.json({
      total: Number(stats.total) || 0,
      active: Number(stats.active) || 0,
      inactive: Number(stats.inactive) || 0,
    });
  } catch (error) {
    console.error('Error fetching teacher stats:', error);
    return NextResponse.json({ total: 0, active: 0, inactive: 0 });
  }
}