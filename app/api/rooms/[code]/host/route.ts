import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateHost } from '@/lib/room-api';
import { normalizeRoomCode } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function GET(_request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const room = await authenticateHost(code);
    if (!room) return NextResponse.json({ error: 'Host access expired. Enter the host PIN again.' }, { status: 401 });
    const db = getSupabaseAdmin();
    const [{ data: players, error: playersError }, { data: winners, error: winnersError }, { data: prompts, error: promptsError }] = await Promise.all([
      db.from('players').select('id,name,code_digit,created_at').eq('room_id', room.id).order('created_at'),
      db.from('winners').select('id,player_id,win_type,validated_at,status').eq('room_id', room.id).order('validated_at'),
      db.from('prompts').select('id,text,room_id').or('room_id.is.null,room_id.eq.' + room.id).order('created_at')
    ]);
    if (playersError) throw playersError;
    if (winnersError) throw winnersError;
    if (promptsError) throw promptsError;
    const names = new Map((players ?? []).map((player) => [player.id, player.name]));
    return NextResponse.json({
      room: { id: room.id, code, eventName: room.event_name, status: room.status, maxWinners: room.max_winners },
      players: players ?? [],
      winners: (winners ?? []).map((winner) => ({ ...winner, playerName: names.get(winner.player_id) ?? 'Player' })),
      prompts: prompts ?? []
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('[GatherPlay host state]', error);
    return NextResponse.json({ error: 'Could not load the host control panel.' }, { status: 500 });
  }
}
