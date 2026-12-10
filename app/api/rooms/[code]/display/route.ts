import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { normalizeRoomCode } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function GET(_request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const db = getSupabaseAdmin();
    const { data: room, error } = await db.from('rooms').select('id,code,event_name,status,max_winners,started_at,paused_at,paused_total_seconds,ended_at').eq('code', code).maybeSingle();
    if (error) throw error;
    if (!room) return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
    const [{ count: playerCount, error: countError }, { data: winners, error: winnerError }] = await Promise.all([
      db.from('players').select('*', { count: 'exact', head: true }).eq('room_id', room.id),
      db.from('winners').select('id,player_id,win_type,validated_at,status').eq('room_id', room.id).eq('status','APPROVED').order('validated_at',{ascending:true})
    ]);
    if (countError) throw countError;
    if (winnerError) throw winnerError;
    const playerIds = (winners ?? []).map((w) => w.player_id);
    const { data: playerRows, error: namesError } = playerIds.length
      ? await db.from('players').select('id,name').in('id', playerIds)
      : { data: [], error: null };
    if (namesError) throw namesError;
    const names = new Map((playerRows ?? []).map((p) => [p.id,p.name]));
    const timerEnd = room.paused_at ?? room.ended_at ?? new Date().toISOString();
    const elapsedSeconds = room.started_at ? Math.max(0, Math.floor((new Date(timerEnd).getTime() - new Date(room.started_at).getTime()) / 1000) - (room.paused_total_seconds ?? 0)) : 0;
    return NextResponse.json({
      room: { code: room.code, eventName: room.event_name, status: room.status, maxWinners: room.max_winners, elapsedSeconds },
      playerCount: playerCount ?? 0,
      winners: (winners ?? []).map((w) => ({ ...w, playerName: names.get(w.player_id) ?? 'Player' })),
      recentTicker: (winners ?? []).slice(-5).reverse().map((w) => ({ playerName: names.get(w.player_id) ?? 'Player', winType: w.win_type, at: w.validated_at }))
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('[GatherPlay display state]', error);
    return NextResponse.json({ error: 'Could not load the display screen.' }, { status: 500 });
  }
}
