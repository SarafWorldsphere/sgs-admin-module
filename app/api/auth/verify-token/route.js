import { NextResponse } from 'next/server';
import { verifyAdminToken } from '../../../../lib/auth-verify';

export async function GET(request) {
  const user = await verifyAdminToken(request);

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json({ success: true, user });
}
