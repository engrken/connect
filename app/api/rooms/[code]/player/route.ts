import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { getPlayerToken, hashToken, normalizeRoomCode } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function GET(request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const token = getPlayerToken(request);
    if (!token) {
      return NextResponse.json({ error: 'Your player session is invalid. Rejoin with the room code.' }, { status: 401 });
    }

    const db = getSupabaseAdmin();
    const { data, error } = await db.rpc('get_player_state', {
      p_room_code: code,
      p_session_token_hash: hashToken(token)
    });
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Your player session is invalid. Rejoin with the room code.' }, { status: 401 });
    }

    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store, max-age=0' }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') {
      return NextResponse.json({ error: 'The game database is not configured.' }, { status: 503 });
    }
    console.error('[GatherPlay player state]', error);
    return NextResponse.json({ error: 'Could not load the player card.' }, { status: 500 });
  }
}
