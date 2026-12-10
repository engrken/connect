export type PlayerSession = { playerId: string; token: string; name: string; codeDigit: string };

export function savePlayerSession(storage: Pick<Storage, 'setItem'>, roomCode: string, session: PlayerSession) {
  storage.setItem('gatherplay-player-' + roomCode.toLowerCase(), JSON.stringify(session));
}

export function loadPlayerSession(storage: Pick<Storage, 'getItem'>, roomCode: string): PlayerSession | null {
  const raw = storage.getItem('gatherplay-player-' + roomCode.toLowerCase());
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerSession>;
    if (typeof parsed.playerId !== 'string' || typeof parsed.token !== 'string' || typeof parsed.name !== 'string' || typeof parsed.codeDigit !== 'string') return null;
    return parsed as PlayerSession;
  } catch {
    return null;
  }
}
