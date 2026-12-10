export type PlayerRoomStatus = 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'ENDED';

/**
 * Keep the active round responsive while reducing idle traffic.
 * Ended rooms are polled infrequently so a host reset can still be detected.
 */
export function getPlayerPollIntervalMs(status: PlayerRoomStatus | null): number {
  switch (status) {
    case 'ACTIVE':
      return 5000;
    case 'LOBBY':
      return 10000;
    case 'PAUSED':
      return 15000;
    case 'ENDED':
      return 30000;
    default:
      return 10000;
  }
}
