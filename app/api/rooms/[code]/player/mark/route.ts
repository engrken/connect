import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { broadcastRoomUpdate } from '@/lib/room-api';
import { getPlayerToken, hashToken, normalizeRoomCode } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const token = getPlayerToken(request);
    if (!token) {
      return NextResponse.json({ error: 'Your player session is invalid. Rejoin the room.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const squareIndex = Number(body.squareIndex);
    const targetCode = typeof body.targetCode === 'string' ? body.targetCode.trim() : '';
    if (!Number.isInteger(squareIndex) || squareIndex < 0 || squareIndex > 24 || squareIndex === 12) {
      return NextResponse.json({ error: 'Choose a valid open square.' }, { status: 400 });
    }
    if (!/^\d{4}$/.test(targetCode)) {
      return NextResponse.json({ error: 'Enter a valid four-digit player code.' }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data, error } = await db.rpc('submit_player_square_mark', {
      p_room_code: code,
      p_session_token_hash: hashToken(token),
      p_square_index: squareIndex,
      p_target_code: targetCode
    });
    if (error) {
      const messages: Record<string, string> = {
        PLAYER_SESSION_INVALID: 'Your player session is invalid. Rejoin the room.',
        CANNOT_USE_OWN_CODE: 'You cannot use your own player code.',
        TARGET_CODE_NOT_FOUND: 'That code does not belong to a player in this room.',
        TARGET_CODE_ALREADY_USED: 'You already used that player code on another square.',
        SQUARE_ALREADY_COMPLETED: 'That square has already been completed.',
        GAME_NOT_ACTIVE: 'The host has not started the game or has paused it.',
        INVALID_SQUARE: 'Choose a valid open square.'
      };
      const key = Object.keys(messages).find((candidate) => error.message.includes(candidate));
      const status = key === 'PLAYER_SESSION_INVALID' ? 401 : 409;
      return NextResponse.json({ error: key ? messages[key] : 'That square could not be marked.' }, { status });
    }

    await broadcastRoomUpdate(code);
    return NextResponse.json({ result: data }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') {
      return NextResponse.json({ error: 'The game database is not configured.' }, { status: 503 });
    }
    console.error('[GatherPlay mark square]', error);
    return NextResponse.json({ error: 'Could not submit the square mark.' }, { status: 500 });
  }
}
