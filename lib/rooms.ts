import { createHash, randomBytes } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export type RoomStatus = 'waiting' | 'playing' | 'finished';
export type PlayerRole = 'host' | 'player';

export type RoomPlayer = {
  id: string;
  name: string;
  role: PlayerRole;
  card: string[];
  marks: number[];
  claimAt?: number;
};

export type RoomState = {
  code: string;
  title: string;
  hostId: string;
  status: RoomStatus;
  players: RoomPlayer[];
  winnerId?: string;
};

export type SessionIdentity = {
  id: string;
  name: string;
  role: PlayerRole;
  roomId: string;
};

export function normalizeCode(value: string): string {
  return value.trim().toUpperCase();
}

export function sessionCookieName(code: string): string {
  return 'gp_session_' + normalizeCode(code).toLowerCase();
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function attachSessionCookie(response: NextResponse, code: string, token: string) {
  response.cookies.set(sessionCookieName(code), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/rooms/' + normalizeCode(code),
    maxAge: 60 * 60 * 24
  });
}

export async function authenticateRoomPlayer(
  request: NextRequest,
  code: string
): Promise<SessionIdentity | null> {
  const normalizedCode = normalizeCode(code);
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalizedCode)) return null;

  const token = request.cookies.get(sessionCookieName(normalizedCode))?.value;
  if (!token) return null;

  const db = getDb();
  const rows = await db\`
    SELECT p.id, p.name, p.role, p.room_id
    FROM gp_players p
    INNER JOIN gp_rooms r ON r.id = p.room_id
    WHERE r.code = \${normalizedCode}
      AND p.session_hash = \${hashSessionToken(token)}
      AND r.expires_at > now()
    LIMIT 1
  \`;

  if (!rows[0]) return null;
  return {
    id: String(rows[0].id),
    name: String(rows[0].name),
    role: rows[0].role as PlayerRole,
    roomId: String(rows[0].room_id)
  };
}

export async function getRoomState(code: string, viewerPlayerId: string): Promise<RoomState | null> {
  const normalizedCode = normalizeCode(code);
  const db = getDb();
  const rooms = await db\`
    SELECT id, code, title, status, winner_player_id
    FROM gp_rooms
    WHERE code = \${normalizedCode} AND expires_at > now()
    LIMIT 1
  \`;
  if (!rooms[0]) return null;

  const room = rooms[0];
  const players = await db\`
    SELECT id, name, role, card, marks, claimed_at
    FROM gp_players
    WHERE room_id = \${room.id}
    ORDER BY joined_at ASC
  \`;

  const host = players.find((player) => player.role === 'host');
  return {
    code: String(room.code),
    title: String(room.title),
    status: room.status as RoomStatus,
    hostId: host ? String(host.id) : '',
    winnerId: room.winner_player_id ? String(room.winner_player_id) : undefined,
    players: players.map((player) => ({
      id: String(player.id),
      name: String(player.name),
      role: player.role as PlayerRole,
      // A player only receives their own card. The host sees check-in and claim status, not other cards.
      card: String(player.id) === viewerPlayerId ? (player.card as string[]) : [],
      marks: (player.marks as number[]) ?? [12],
      claimAt: player.claimed_at ? new Date(player.claimed_at as string | Date).getTime() : undefined
    }))
  };
}

export function apiError(error: unknown): NextResponse {
  const message = error instanceof Error ? error.message : '';
  if (message === 'DATABASE_URL_NOT_CONFIGURED') {
    const { NextResponse } = require('next/server') as typeof import('next/server');
    return NextResponse.json(
      { error: 'The GatherPlay database is not connected yet. Please finish the Neon project setup.' },
      { status: 503 }
    );
  }
  console.error('[GatherPlay API]', error);
  const { NextResponse } = require('next/server') as typeof import('next/server');
  return NextResponse.json({ error: 'The room service encountered an error. Please try again.' }, { status: 500 });
}
