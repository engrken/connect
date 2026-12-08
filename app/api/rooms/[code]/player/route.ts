import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticatePlayer } from '@/lib/room-api';
import { normalizeRoomCode } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function GET(request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const session = await authenticatePlayer(request, code);
    if (!session) return NextResponse.json({ error: 'Your player session is invalid. Rejoin with the room code.' }, { status: 401 });
    const db = getSupabaseAdmin();
    const [{ data: card, error: cardError }, { data: winners, error: winnerError }] = await Promise.all([
      db.from('player_cards').select('grid,completed_squares').eq('player_id', session.player.id).single(),
      db.from('winners').select('id,status,win_type').eq('room_id', session.room.id).eq('player_id', session.player.id).order('validated_at', { ascending: false }).limit(1)
    ]);
    if (cardError) throw cardError;
    if (winnerError) throw winnerError;
    return NextResponse.json({
      room: { code, eventName: session.room.event_name, status: session.room.status, maxWinners: session.room.max_winners },
      player: { id: session.player.id, name: session.player.name, codeDigit: session.player.code_digit },
      card: card.grid,
      completedSquares: card.completed_squares ?? {},
      winner: winners?.[0] ?? null
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('[GatherPlay player state]', error);
    return NextResponse.json({ error: 'Could not load the player card.' }, { status: 500 });
  }
}
