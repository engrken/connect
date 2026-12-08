import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createBingoCard, hasBingo } from '@/lib/bingo';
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
    if (identity.role !== 'host') return NextResponse.json({ error: 'Only the host can control this game.' }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : '';
    const db = getDb();

    if (action === 'start') {
      const rows = await db\`
        UPDATE gp_rooms SET status = 'playing', updated_at = now()
        WHERE code = \${code} AND status = 'waiting'
        RETURNING id
      \`;
      if (!rows[0]) return NextResponse.json({ error: 'This room cannot be started in its current state.' }, { status: 409 });
    } else if (action === 'finish') {
      const rows = await db\`
        UPDATE gp_rooms SET status = 'finished', updated_at = now()
        WHERE code = \${code} AND status <> 'finished'
        RETURNING id
      \`;
      if (!rows[0]) return NextResponse.json({ error: 'This game has already ended.' }, { status: 409 });
    } else if (action === 'approve') {
      const playerId = typeof body.playerId === 'string' ? body.playerId : '';
      const claimed = await db\`
        SELECT p.marks, p.claimed_at
        FROM gp_players p
        INNER JOIN gp_rooms r ON r.id = p.room_id
        WHERE p.id = \${playerId} AND r.code = \${code}
        LIMIT 1
      \`;
      if (!claimed[0]?.claimed_at || !hasBingo((claimed[0].marks as number[]) ?? [])) {
        return NextResponse.json({ error: 'That player does not have a valid BINGO claim.' }, { status: 409 });
      }
      const rows = await db\`
        UPDATE gp_rooms SET status = 'finished', winner_player_id = \${playerId}, updated_at = now()
        WHERE code = \${code} AND status = 'playing' AND winner_player_id IS NULL
        RETURNING id
      \`;
      if (!rows[0]) return NextResponse.json({ error: 'A winner has already been confirmed or the game has ended.' }, { status: 409 });
    } else if (action === 'restart') {
      await db.begin(async (tx) => {
        const rooms = await tx\`SELECT id FROM gp_rooms WHERE code = \${code} AND status = 'finished' LIMIT 1\`;
        if (!rooms[0]) throw new Error('ROOM_NOT_FINISHED');
        const players = await tx\`SELECT id FROM gp_players WHERE room_id = \${rooms[0].id}\`;
        for (const player of players) {
          await tx\`
            UPDATE gp_players
            SET card = \${JSON.stringify(createBingoCard())}::jsonb,
                marks = ARRAY[12]::smallint[],
                claimed_at = NULL
            WHERE id = \${player.id}
          \`;
        }
        await tx\`
          UPDATE gp_rooms
          SET status = 'waiting', winner_player_id = NULL, updated_at = now()
          WHERE id = \${rooms[0].id}
        \`;
      });
    } else {
      return NextResponse.json({ error: 'Unknown host action.' }, { status: 400 });
    }

    const room = await getRoomState(code, identity.id);
    return NextResponse.json({ room, playerId: identity.id, role: 'host' });
  } catch (error) {
    if (error instanceof Error && error.message === 'ROOM_NOT_FINISHED') {
      return NextResponse.json({ error: 'Finish the current round before restarting.' }, { status: 409 });
    }
    return apiError(error);
  }
}
