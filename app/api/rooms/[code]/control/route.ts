import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { authenticateHost, broadcastRoomUpdate } from '@/lib/room-api';
import { normalizeRoomCode, sanitizeName } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ code: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    const code = normalizeRoomCode((await context.params).code);
    const room = await authenticateHost(code);
    if (!room) return NextResponse.json({ error: 'Host access expired. Enter the host PIN again.' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : '';
    const db = getSupabaseAdmin();

    if (action === 'start') {
      if (room.status !== 'LOBBY') return NextResponse.json({ error: 'The room must be in the lobby before starting.' }, { status: 409 });
      const { error } = await db.from('rooms').update({ status: 'ACTIVE', started_at: new Date().toISOString() }).eq('id', room.id);
      if (error) throw error;
    } else if (action === 'pause') {
      if (room.status !== 'ACTIVE') return NextResponse.json({ error: 'Only an active game can be paused.' }, { status: 409 });
      const { error } = await db.from('rooms').update({ status: 'PAUSED', paused_at: new Date().toISOString() }).eq('id', room.id);
      if (error) throw error;
    } else if (action === 'resume') {
      if (room.status !== 'PAUSED') return NextResponse.json({ error: 'This game is not paused.' }, { status: 409 });
      const { error } = await db.from('rooms').update({ status: 'ACTIVE', paused_total_seconds: (room.paused_total_seconds ?? 0) + Math.max(0, Math.floor((Date.now() - new Date(room.paused_at).getTime()) / 1000)), paused_at: null }).eq('id', room.id);
      if (error) throw error;
    } else if (action === 'end') {
      const { error } = await db.from('rooms').update({ status: 'ENDED', ended_at: new Date().toISOString(), paused_total_seconds: (room.paused_total_seconds ?? 0) + (room.paused_at ? Math.max(0, Math.floor((Date.now() - new Date(room.paused_at).getTime()) / 1000)) : 0), paused_at: null }).eq('id', room.id);
      if (error) throw error;
    } else if (action === 'reset') {
      const { error } = await db.rpc('host_reset_room', { p_room_id: room.id });
      if (error) throw error;
    } else if (action === 'approve' || action === 'reject') {
      const winnerId = typeof body.winnerId === 'string' ? body.winnerId : '';
      const { data: winner, error: winnerError } = await db.from('winners')
        .select('id,status').eq('id', winnerId).eq('room_id', room.id).maybeSingle();
      if (winnerError) throw winnerError;
      if (!winner || winner.status !== 'PENDING') return NextResponse.json({ error: 'That win claim is no longer pending.' }, { status: 409 });
      if (action === 'approve') {
        const { count, error: countError } = await db.from('winners').select('*', { count: 'exact', head: true })
          .eq('room_id', room.id).eq('status','APPROVED');
        if (countError) throw countError;
        if ((count ?? 0) >= room.max_winners) return NextResponse.json({ error: 'The room has reached its winner limit.' }, { status: 409 });
      }
      const { error } = await db.from('winners').update({ status: action === 'approve' ? 'APPROVED' : 'REJECTED', reviewed_at: new Date().toISOString() })
        .eq('id', winnerId).eq('status','PENDING');
      if (error) throw error;
    } else if (action === 'remove_player') {
      const playerId = typeof body.playerId === 'string' ? body.playerId : '';
      const { error } = await db.from('players').delete().eq('id', playerId).eq('room_id', room.id);
      if (error) throw error;
    } else if (action === 'add_prompt') {
      const text = sanitizeName(body.text).slice(0, 120);
      if (text.length < 4) return NextResponse.json({ error: 'Enter a prompt with at least four characters.' }, { status: 400 });
      if (room.status !== 'LOBBY') return NextResponse.json({ error: 'Prompts can only be edited before the game starts.' }, { status: 409 });
      const { error } = await db.from('prompts').insert({ room_id: room.id, text });
      if (error) throw error;
    } else if (action === 'update_prompt') {
      const promptId = typeof body.promptId === 'string' ? body.promptId : '';
      const text = sanitizeName(body.text).slice(0, 120);
      if (!promptId || text.length < 4) return NextResponse.json({ error: 'Choose a prompt and enter valid text.' }, { status: 400 });
      if (room.status !== 'LOBBY') return NextResponse.json({ error: 'Prompts can only be edited before the game starts.' }, { status: 409 });
      const { error } = await db.from('prompts').update({ text }).eq('id', promptId).eq('room_id', room.id);
      if (error) throw error;
    } else if (action === 'remove_prompt') {
      const promptId = typeof body.promptId === 'string' ? body.promptId : '';
      if (!promptId) return NextResponse.json({ error: 'Choose a prompt to remove.' }, { status: 400 });
      if (room.status !== 'LOBBY') return NextResponse.json({ error: 'Prompts can only be edited before the game starts.' }, { status: 409 });
      const { error } = await db.from('prompts').delete().eq('id', promptId).eq('room_id', room.id);
      if (error) throw error;
    } else {
      return NextResponse.json({ error: 'Unknown host action.' }, { status: 400 });
    }

    await broadcastRoomUpdate(code);
    return NextResponse.json({ success: true, action });
  } catch (error) {
    console.error('[GatherPlay host control]', error);
    return NextResponse.json({ error: 'The host action could not be completed.' }, { status: 500 });
  }
}
