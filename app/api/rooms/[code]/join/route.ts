import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { makePlayerCode, makeToken, hashToken, normalizeRoomCode, isValidRoomCode, sanitizeName } from '@/lib/security';
import { broadcastRoomUpdate } from '@/lib/room-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    if (!isValidRoomCode(code)) return NextResponse.json({ error: 'Enter a valid six-character room code.' }, { status: 400 });
    const body = await request.json().catch(() => ({}));
    const requestedName = sanitizeName(body.name);
    if (!requestedName) return NextResponse.json({ error: 'Enter a valid player name.' }, { status: 400 });

    const db = getSupabaseAdmin();
    const { data: room, error: roomError } = await db.from('rooms')
      .select('id,code,event_name,status').eq('code', code).maybeSingle();
    if (roomError) throw roomError;
    if (!room) return NextResponse.json({ error: 'Room not found. Check the code with your host.' }, { status: 404 });
    if (room.status !== 'LOBBY') return NextResponse.json({ error: 'This room is no longer accepting new players.' }, { status: 409 });

    const { data: existing, error: namesError } = await db.from('players').select('name').eq('room_id', room.id);
    if (namesError) throw namesError;
    const usedNames = new Set((existing ?? []).map((p: {name:string}) => p.name.toLocaleLowerCase()));
    let name = requestedName;
    if (usedNames.has(name.toLocaleLowerCase())) {
      let suffix = 2;
      while (usedNames.has((requestedName + ' (' + suffix + ')').toLocaleLowerCase())) suffix++;
      name = (requestedName.slice(0, Math.max(1, 40 - String(suffix).length - 3)) + ' (' + suffix + ')').slice(0,40);
    }

    let player: any = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      const codeDigit = makePlayerCode();
      const { data, error } = await db.from('players').insert({
        id: randomUUID(), room_id: room.id, name, code_digit: codeDigit, session_token_hash: hashToken(makeToken())
      }).select('id,name,code_digit').single();
      if (!error && data) {
        const token = (await db.from('players').select('session_token_hash').eq('id', data.id).single()).data;
        player = { ...data, codeDigit, tokenHash: data.session_token_hash ?? token?.session_token_hash };
        // The raw token is created in the next step; store only its hash.
        break;
      }
      if (error.code !== '23505') throw error;
    }
    if (!player) return NextResponse.json({ error: 'No player codes are available in this room.' }, { status: 503 });

    // Rotate the opaque client token once the player id has been allocated.
    const clientToken = makeToken();
    const { error: tokenError } = await db.from('players').update({ session_token_hash: hashToken(clientToken) }).eq('id', player.id);
    if (tokenError) throw tokenError;

    const [{ data: globalPrompts, error: globalError }, { data: roomPrompts, error: roomPromptError }] = await Promise.all([
      db.from('prompts').select('id,text').is('room_id', null),
      db.from('prompts').select('id,text').eq('room_id', room.id)
    ]);
    if (globalError) throw globalError;
    if (roomPromptError) throw roomPromptError;
    const prompts = shuffle([...(globalPrompts ?? []), ...(roomPrompts ?? [])]);
    if (prompts.length < 24) return NextResponse.json({ error: 'The room does not have enough bingo prompts. Please contact the host.' }, { status: 503 });
    const grid = [...prompts.slice(0,12), { free: true, text: 'FREE' }, ...prompts.slice(12,24)];
    const { error: cardError } = await db.from('player_cards').insert({ player_id: player.id, grid, completed_squares: {} });
    if (cardError) throw cardError;

    await broadcastRoomUpdate(code);
    return NextResponse.json({
      player: { id: player.id, name: player.name, codeDigit: player.code_digit },
      room: { code, eventName: room.event_name, status: room.status },
      sessionToken: clientToken,
      card: grid
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'SUPABASE_ENV_MISSING') return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
    console.error('[GatherPlay join room]', error);
    return NextResponse.json({ error: 'Could not join the room. Please try again.' }, { status: 500 });
  }
}
