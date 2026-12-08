import { NextRequest, NextResponse } from 'next/server';
import { hasBingo } from '@/lib/bingo';
import { getDb } from '@/lib/db';
import { apiError, authenticateRoomPlayer, getRoomState, normalizeCode } from '@/lib/rooms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ code: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    const { code: rawCode } = await context.params;
    const code = normalizeCode(rawCode);
    const identity = await authenticateRoomPlayer(request, code);
    if (!identity) return NextResponse.json({ error: 'Your room session has expired. Join again.' }, { status: 401 });

    const db = getDb();
    const players = await db\`
      SELECT p.marks, p.claimed_at, r.status
      FROM gp_players p
      INNER JOIN gp_rooms r ON r.id = p.room_id
      WHERE p.id = \${identity.id} AND r.code = \${code}
      LIMIT 1
    \`;
    if (!players[0] || players[0].status !== 'playing') {
      return NextResponse.json({ error: 'The game is not currently live.' }, { status: 409 });
    }
    if (!hasBingo((players[0].marks as number[]) ?? [])) {
      return NextResponse.json({ error: 'Complete a full row, column, or diagonal before claiming BINGO.' }, { status: 400 });
    }
    await db\`
      UPDATE gp_players SET claimed_at = COALESCE(claimed_at, now())
      WHERE id = \${identity.id}
    \`;

    const room = await getRoomState(code, identity.id);
    return NextResponse.json({ room });
  } catch (error) {
    return apiError(error);
  }
}
