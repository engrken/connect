import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { getPlayerToken, hashToken, hostCookieName } from '@/lib/security';

export async function authenticatePlayer(request: Request, roomCode: string) {
  const token = getPlayerToken(request);
  if (!token) return null;
  const db = getSupabaseAdmin();
  const { data: room, error: roomError } = await db.from('rooms').select('id,status,max_winners,event_name,code').eq('code', roomCode).maybeSingle();
  if (roomError || !room) return null;
  const { data: player, error } = await db.from('players')
    .select('id,room_id,name,code_digit,session_token_hash')
    .eq('room_id', room.id).eq('session_token_hash', hashToken(token)).maybeSingle();
  if (error || !player) return null;
  return { room, player };
}

export async function authenticateHost(roomCode: string) {
  const cookieStore = await cookies();
  const token = cookieStore.get(hostCookieName(roomCode))?.value;
  if (!token) return null;
  const db = getSupabaseAdmin();
  const { data: room, error } = await db.from('rooms')
    .select('id,code,event_name,status,max_winners,passcode,host_session_token_hash,paused_at,paused_total_seconds')
    .eq('code', roomCode).maybeSingle();
  if (error || !room || !room.host_session_token_hash || room.host_session_token_hash !== hashToken(token)) return null;
  return room;
}

export async function broadcastRoomUpdate(roomCode: string) {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return;
  try {
    const response = await fetch(url + '/realtime/v1/api/broadcast', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{
          topic: 'room-' + roomCode,
          event: 'room-updated',
          payload: { type: 'refresh' }
        }]
      }),
      cache: 'no-store'
    });
    if (!response.ok) {
      console.error('[GatherPlay broadcast] Realtime returned HTTP', response.status);
    }
  } catch (error) {
    console.error('[GatherPlay broadcast]', error);
  }
}
