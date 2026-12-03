import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Please login through the SGS Login Portal.' },
    { status: 403 }
  );
}