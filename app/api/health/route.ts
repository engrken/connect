import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();
    const rows = await db\`
      SELECT
        to_regclass('public.gp_rooms') IS NOT NULL AS rooms_ready,
        to_regclass('public.gp_players') IS NOT NULL AS players_ready
    \`;
    const ready = Boolean(rows[0]?.rooms_ready && rows[0]?.players_ready);
    return NextResponse.json(
      { ready, database: ready ? 'connected' : 'schema_pending' },
      { status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message !== 'DATABASE_URL_NOT_CONFIGURED') console.error('[GatherPlay health]', error);
    return NextResponse.json(
      { ready: false, database: message === 'DATABASE_URL_NOT_CONFIGURED' ? 'not_configured' : 'unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
