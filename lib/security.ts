import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

export function makeToken(): string {
  return randomUUID();
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function makePasscodeHash(passcode: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(passcode, salt, 64).toString('hex');
  return salt + ':' + hash;
}

export function verifyPasscode(passcode: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) return false;
  const actual = scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function sanitizeName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(/[<>\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

export function normalizeRoomCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidRoomCode(value: string): boolean {
  return /^[A-HJ-NP-Z2-9]{6}$/.test(value);
}

export function getPlayerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? '';
  const match = header.match(/^Bearer\s+([0-9a-f-]{36})$/i);
  return match?.[1] ?? null;
}

export function hostCookieName(code: string): string {
  return 'gp_host_' + code.toLowerCase();
}

export function playerStorageKey(code: string): string {
  return 'gatherplay-player-' + code.toLowerCase();
}

export function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[randomBytes(1)[0] % chars.length]).join('');
}

export function makePlayerCode(): string {
  return String(randomBytes(4).readUInt32BE(0) % 9000 + 1000);
}
