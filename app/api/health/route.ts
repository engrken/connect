import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const [{ error: roomsError }, { error: promptsError }] = await Promise.all([
      db.from('rooms').select('id').limit(1),
      db.from('prompts').select('id').limit(1)
    ]);
    if (roomsError || promptsError) {
      return NextResponse.json({ ready: false, database: 'schema_pending' }, { status: 503 });
    }
    return NextResponse.json({ ready: true, database: 'connected' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') return NextResponse.json({ ready: false, database: 'not_configured' }, { status: 503 });
    console.error('[GatherPlay health]', error);
    return NextResponse.json({ ready: false, database: 'unavailable' }, { status: 503 });
  }
}
