import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { hostCookieName, hashToken, makeToken, normalizeRoomCode, verifyPasscode } from '@/lib/security';
import { broadcastRoomUpdate } from '@/lib/room-api';
import { consumeRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    if (!await consumeRateLimit(request, 'host-pin', 8, 15 * 60)) {
      return NextResponse.json({ error: 'Too many PIN attempts. Please wait 15 minutes before trying again.' }, { status: 429 });
    }
    const code = normalizeRoomCode((await context.params).code);
    const { pin } = await request.json().catch(() => ({}));
    if (typeof pin !== 'string' || pin.length < 4 || pin.length > 64) return NextResponse.json({ error: 'Enter the host PIN.' }, { status: 400 });
    const db = getSupabaseAdmin();
    const { data: room, error } = await db.from('rooms').select('id,code,passcode').eq('code', code).maybeSingle();
    if (error) throw error;
    if (!room || !verifyPasscode(pin, room.passcode)) return NextResponse.json({ error: 'The host PIN is incorrect.' }, { status: 401 });
    if (process.env.HOST_PASSCODE && process.env.HOST_PASSCODE !== pin) return NextResponse.json({ error: 'This host PIN is no longer valid.' }, { status: 401 });

    const token = makeToken();
    const { error: updateError } = await db.from('rooms').update({ host_session_token_hash: hashToken(token) }).eq('id', room.id);
    if (updateError) throw updateError;
    const response = NextResponse.json({ success: true, hostUrl: '/host/' + code, displayUrl: '/display/' + code });
    response.cookies.set(hostCookieName(code), token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/api/rooms/' + code, maxAge: 60 * 60 * 12
    });
    await broadcastRoomUpdate(code);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
    if (message === 'RATE_LIMIT_UNAVAILABLE') return NextResponse.json({ error: 'Host access is temporarily unavailable. Please try again.' }, { status: 503 });
    console.error('[GatherPlay host verify]', error);
    return NextResponse.json({ error: 'Could not verify host access.' }, { status: 500 });
  }
}
