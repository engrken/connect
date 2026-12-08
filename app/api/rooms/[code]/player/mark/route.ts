import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticatePlayer, broadcastRoomUpdate } from '@/lib/room-api';
import { normalizeRoomCode } from '@/lib/security';
import { validateSquareMark } from '@/lib/bingo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const session = await authenticatePlayer(request, code);
    if (!session) return NextResponse.json({ error: 'Your player session is invalid. Rejoin the room.' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const squareIndex = Number(body.squareIndex);
    const targetCode = typeof body.targetCode === 'string' ? body.targetCode.trim() : '';
    const db = getSupabaseAdmin();
    const { data: card, error: cardError } = await db.from('player_cards').select('completed_squares').eq('player_id', session.player.id).single();
    if (cardError) throw cardError;
    const validation = validateSquareMark({
      ownCode: session.player.code_digit,
      targetCode,
      squareIndex,
      completedSquares: card.completed_squares ?? {}
    });
    if (!validation.valid) return NextResponse.json({ error: validation.reason }, { status: 409 });

    const { data, error } = await db.rpc('submit_square_mark', {
      p_player_id: session.player.id,
      p_square_index: squareIndex,
      p_target_code: targetCode
    });
    if (error) {
      const messages: Record<string,string> = {
        CANNOT_USE_OWN_CODE: 'You cannot use your own player code.',
        TARGET_CODE_NOT_FOUND: 'That code does not belong to a player in this room.',
        TARGET_CODE_ALREADY_USED: 'You already used that player code on another square.',
        SQUARE_ALREADY_COMPLETED: 'That square has already been completed.',
        GAME_NOT_ACTIVE: 'The host has not started the game or has paused it.',
        INVALID_SQUARE: 'Choose a valid open square.'
      };
      const key = Object.keys(messages).find((candidate) => error.message.includes(candidate));
      return NextResponse.json({ error: key ? messages[key] : 'That square could not be marked.' }, { status: 409 });
    }
    await broadcastRoomUpdate(code);
    return NextResponse.json({ result: data });
  } catch (error) {
    console.error('[GatherPlay mark square]', error);
    return NextResponse.json({ error: 'Could not submit the square mark.' }, { status: 500 });
  }
}
