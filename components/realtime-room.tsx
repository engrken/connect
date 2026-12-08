'use client';

import { useEffect } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase-browser';

export function RealtimeRoom({ roomCode, onRefresh }: { roomCode: string; onRefresh: () => void }) {
  useEffect(() => {
    const supabase = getSupabaseBrowser();
    let connected = false;
    let fallback: ReturnType<typeof setInterval> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    const startFallback = () => {
      if (!fallback) fallback = setInterval(onRefresh, 3000);
    };
    const stopFallback = () => {
      if (fallback) clearInterval(fallback);
      fallback = undefined;
    };

    if (!supabase) {
      startFallback();
      return () => { stopFallback(); };
    }

    const channel = supabase.channel('room-' + roomCode, {
      config: { broadcast: { self: false } }
    }).on('broadcast', { event: 'room-updated' }, () => onRefresh());

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        connected = true;
        stopFallback();
        if (reconnectTimer) clearTimeout(reconnectTimer);
      } else {
        connected = false;
        startFallback();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => { void channel.subscribe(); }, 5000);
        }
      }
    });

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      stopFallback();
      void supabase.removeChannel(channel);
    };
  }, [roomCode, onRefresh]);

  return null;
}
