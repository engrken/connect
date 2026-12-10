import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { makePasscodeHash, makeRoomCode, hashToken, makeToken } from '@/lib/security';
import { hostCookieName } from '@/lib/security';
import { consumeRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    if (!await consumeRateLimit(request, 'room-create', 10, 60 * 60)) {
      return NextResponse.json({ error: 'Too many room creation attempts. Please try again later.' }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    const pin = typeof body.hostPin === 'string' ? body.hostPin : '';
    const configuredPin = process.env.HOST_PASSCODE ?? '';
    if (!configuredPin || pin.length < 4 || pin.length > 64 || pin !== configuredPin) {
      return NextResponse.json({ error: 'The host PIN is invalid or HOST_PASSCODE is not configured.' }, { status: 401 });
    }
    const eventName = typeof body.eventName === 'string' ? body.eventName.trim().slice(0, 80) || 'Human Bingo' : 'Human Bingo';
    const maxWinners = Number.isInteger(body.maxWinners) ? Math.min(25, Math.max(1, body.maxWinners)) : 3;
    const db = getSupabaseAdmin();
    let room: any = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = makeRoomCode();
      const token = makeToken();
      const { data, error } = await db.from('rooms').insert({
        id: randomUUID(),
        code,
        event_name: eventName,
        status: 'LOBBY',
        passcode: makePasscodeHash(pin),
        host_session_token_hash: hashToken(token),
        max_winners: maxWinners
      }).select('id,code,event_name,status,max_winners,created_at').single();
      if (!error && data) { room = { ...data, hostToken: token }; break; }
      if (error.code !== '23505') throw error;
    }
    if (!room) return NextResponse.json({ error: 'Could not allocate a unique room code. Please try again.' }, { status: 503 });

    const response = NextResponse.json({
      room: { id: room.id, code: room.code, eventName: room.event_name, status: room.status, maxWinners: room.max_winners },
      hostUrl: '/host/' + room.code,
      displayUrl: '/display/' + room.code,
      playerJoinUrl: '/?room=' + room.code
    }, { status: 201 });
    response.cookies.set(hostCookieName(room.code), room.hostToken, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/api/rooms/' + room.code, maxAge: 60 * 60 * 12
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
    if (message === 'RATE_LIMIT_UNAVAILABLE') return NextResponse.json({ error: 'Room creation is temporarily unavailable. Please try again.' }, { status: 503 });
    console.error('[GatherPlay create room]', error);
    return NextResponse.json({ error: 'Could not create the room. Please try again.' }, { status: 500 });
  }
}
