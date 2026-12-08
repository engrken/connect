import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createBingoCard } from '@/lib/bingo';
import { getDb } from '@/lib/db';
import { apiError, attachSessionCookie, createSessionToken, getRoomState, hashSessionToken } from '@/lib/rooms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const hostName = typeof body.hostName === 'string' ? body.hostName.trim().slice(0, 32) : '';
    const title = typeof body.eventTitle === 'string' ? body.eventTitle.trim().slice(0, 48) || 'Human Bingo' : 'Human Bingo';
    if (!hostName) return NextResponse.json({ error: 'Enter your name to host the game.' }, { status: 400 });

    const db = getDb();
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = makeRoomCode();
      const roomId = randomUUID();
      const playerId = randomUUID();
      const token = createSessionToken();
      try {
        await db.begin(async (tx) => {
          await tx\`
            INSERT INTO gp_rooms (id, code, title, status)
            VALUES (\${roomId}, \${code}, \${title}, 'waiting')
          \`;
          await tx\`
            INSERT INTO gp_players (id, room_id, name, role, card, marks, session_hash)
            VALUES (
              \${playerId}, \${roomId}, \${hostName}, 'host',
              \${JSON.stringify(createBingoCard())}::jsonb, ARRAY[12]::smallint[],
              \${hashSessionToken(token)}
            )
          \`;
        });

        const room = await getRoomState(code, playerId);
        const response = NextResponse.json({ room, playerId, playerName: hostName, role: 'host' }, { status: 201 });
        attachSessionCookie(response, code, token);
        return response;
      } catch (error) {
        if ((error as { code?: string })?.code === '23505') continue;
        throw error;
      }
    }

    return NextResponse.json({ error: 'Could not generate a room code. Please try again.' }, { status: 503 });
  } catch (error) {
    return apiError(error);
  }
}
