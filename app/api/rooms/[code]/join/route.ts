import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createBingoCard } from '@/lib/bingo';
import { getDb } from '@/lib/db';
import { apiError, attachSessionCookie, createSessionToken, getRoomState, hashSessionToken, normalizeCode } from '@/lib/rooms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ code: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    const { code: rawCode } = await context.params;
    const code = normalizeCode(rawCode);
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      return NextResponse.json({ error: 'Enter a valid six-character room code.' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 32) : '';
    if (!name) return NextResponse.json({ error: 'Enter your name to join the game.' }, { status: 400 });

    const db = getDb();
    const rooms = await db\`
      SELECT id, status FROM gp_rooms
      WHERE code = \${code} AND expires_at > now()
      LIMIT 1
    \`;
    if (!rooms[0]) return NextResponse.json({ error: 'Room not found. Check the code with your host.' }, { status: 404 });
    if (rooms[0].status === 'finished') return NextResponse.json({ error: 'This game has already ended.' }, { status: 409 });

    const playerId = randomUUID();
    const token = createSessionToken();
    await db\`
      INSERT INTO gp_players (id, room_id, name, role, card, marks, session_hash)
      VALUES (
        \${playerId}, \${rooms[0].id}, \${name}, 'player',
        \${JSON.stringify(createBingoCard())}::jsonb, ARRAY[12]::smallint[],
        \${hashSessionToken(token)}
      )
    \`;

    const room = await getRoomState(code, playerId);
    const response = NextResponse.json({ room, playerId, playerName: name, role: 'player' }, { status: 201 });
    attachSessionCookie(response, code, token);
    return response;
  } catch (error) {
    return apiError(error);
  }
}
