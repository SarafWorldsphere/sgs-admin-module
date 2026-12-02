import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Public registration is disabled. Please use the SGS Login Portal.' },
    { status: 403 }
  );
}