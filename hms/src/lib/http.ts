import { NextResponse } from 'next/server';
import { AuthError } from '@/lib/guard';
import { QueueError } from '@/lib/queue';

export function apiError(err: unknown) {
  if (err instanceof AuthError || err instanceof QueueError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(err);
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}
