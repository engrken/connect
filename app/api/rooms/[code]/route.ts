import { NextRequest, NextResponse } from 'next/server';
import { apiError, authenticateRoomPlayer, getRoomState, normalizeCode } from '@/lib/rooms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ code: string }> };

export async function GET(request: NextRequest, context: Context) {
  try {
    const { code: rawCode } = await context.params;
    const code = normalizeCode(rawCode);
    const identity = await authenticateRoomPlayer(request, code);
    if (!identity) {
      return NextResponse.json({ error: 'This room session is invalid or has expired. Join again using the room code.' }, { status: 401 });
    }

    const room = await getRoomState(code, identity.id);
    if (!room) return NextResponse.json({ error: 'Room not found or expired.' }, { status: 404 });
    return NextResponse.json({ room, playerId: identity.id, role: identity.role }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' }
    });
  } catch (error) {
    return apiError(error);
  }
}
