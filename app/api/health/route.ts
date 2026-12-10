import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const tables = ['rooms', 'players', 'prompts', 'player_cards', 'winners'] as const;
    const checks = await Promise.all(tables.map((table) => db.from(table).select('id').limit(1)));
    if (checks.some(({ error }) => error)) {
      return NextResponse.json({ ready: false, database: 'schema_pending' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' }
      });
    }
    return NextResponse.json({ ready: true, database: 'connected' }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') {
      return NextResponse.json({ ready: false, database: 'not_configured' }, { status: 503 });
    }
    console.error('[GatherPlay health]', error);
    return NextResponse.json({ ready: false, database: 'unavailable' }, { status: 503 });
  }
}
