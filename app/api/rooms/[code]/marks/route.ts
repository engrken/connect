import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { apiError, authenticateRoomPlayer, getRoomState, normalizeCode } from '@/lib/rooms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ code: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const { code: rawCode } = await context.params;
    const code = normalizeCode(rawCode);
    const identity = await authenticateRoomPlayer(request, code);
    if (!identity) return NextResponse.json({ error: 'Your room session has expired. Join again.' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const marks = Array.isArray(body.marks) ? body.marks : null;
    if (!marks || marks.some((value: unknown) => !Number.isInteger(value) || Number(value) < 0 || Number(value) > 24)) {
      return NextResponse.json({ error: 'The bingo card selection is invalid.' }, { status: 400 });
    }
    const normalizedMarks = [...new Set<number>(marks as number[])];
    if (!normalizedMarks.includes(12) || normalizedMarks.length > 25) {
      return NextResponse.json({ error: 'The FREE SPACE must remain selected.' }, { status: 400 });
    }

    const db = getDb();
    const updated = await db\`
      UPDATE gp_players p
      SET marks = \${normalizedMarks}::smallint[]
      FROM gp_rooms r
      WHERE p.id = \${identity.id}
        AND p.room_id = r.id
        AND r.code = \${code}
        AND r.status = 'playing'
      RETURNING p.id
    \`;
    if (!updated[0]) return NextResponse.json({ error: 'The host has not started this game yet.' }, { status: 409 });

    const room = await getRoomState(code, identity.id);
    return NextResponse.json({ room });
  } catch (error) {
    return apiError(error);
  }
}
