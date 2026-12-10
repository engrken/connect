'use client';

import { useEffect, useRef } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase-browser';

export function RealtimeRoom({ roomCode, onRefresh }: { roomCode: string; onRefresh: () => void }) {
  const refreshRef = useRef(onRefresh);
  useEffect(() => { refreshRef.current = onRefresh; }, [onRefresh]);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    let fallback: ReturnType<typeof setInterval> | undefined;
    const startFallback = () => {
      if (!fallback) fallback = setInterval(() => refreshRef.current(), 3000);
    };
    const stopFallback = () => {
      if (fallback) clearInterval(fallback);
      fallback = undefined;
    };

    if (!supabase) {
      startFallback();
      return () => stopFallback();
    }

    const channel = supabase.channel('room-' + roomCode, {
      config: { broadcast: { self: false } }
    }).on('broadcast', { event: 'room-updated' }, () => refreshRef.current());

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') stopFallback();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') startFallback();
    });

    // Also start polling while the first WebSocket handshake is pending.
    const handshake = setTimeout(startFallback, 5000);
    return () => {
      clearTimeout(handshake);
      stopFallback();
      void supabase.removeChannel(channel);
    };
  }, [roomCode]);

  return null;
}
