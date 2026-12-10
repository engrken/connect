import test from 'node:test';
import assert from 'node:assert/strict';
import { getWinType, validateSquareMark } from '../lib/bingo';
import { loadPlayerSession, savePlayerSession } from '../lib/session-storage';
import { getRateLimitClientKey } from '../lib/rate-limit';
import { getPlayerPollIntervalMs } from '../lib/player-polling';

test('Bingo detects a completed row', () => {
  assert.equal(getWinType([0, 1, 2, 3, 4]), 'row');
});

test('Bingo detects a completed column with the free center included', () => {
  assert.equal(getWinType([2, 7, 17, 22]), 'column');
});

test('Bingo detects a completed diagonal with the free center included', () => {
  assert.equal(getWinType([0, 6, 18, 24]), 'diagonal');
});

test('Bingo does not claim a partial line', () => {
  assert.equal(getWinType([0, 1, 2, 3]), null);
});

test('rejects reuse of the same four-digit player code on another square', () => {
  const result = validateSquareMark({
    ownCode: '1111',
    targetCode: '2345',
    squareIndex: 7,
    completedSquares: { '2': { target_code: '2345' } }
  });
  assert.deepEqual(result, { valid: false, reason: 'TARGET_CODE_ALREADY_USED' });
});

test('rejects a player using their own four-digit code', () => {
  const result = validateSquareMark({
    ownCode: '1111',
    targetCode: '1111',
    squareIndex: 7,
    completedSquares: {}
  });
  assert.deepEqual(result, { valid: false, reason: 'CANNOT_USE_OWN_CODE' });
});

test('rejects attempts to mark the FREE center square', () => {
  const result = validateSquareMark({
    ownCode: '1111',
    targetCode: '2222',
    squareIndex: 12,
    completedSquares: { '12': { free: true } }
  });
  assert.deepEqual(result, { valid: false, reason: 'INVALID_SQUARE' });
});

test('player session is restored from persistent localStorage after a fresh page load', () => {
  const values = new Map<string, string>();
  const storage = {
    setItem(key: string, value: string) { values.set(key, value); },
    getItem(key: string) { return values.get(key) ?? null; }
  };
  const saved = { playerId: 'player-123', token: 'token-uuid', name: 'Taylor', codeDigit: '4821' };
  savePlayerSession(storage, 'ABC234', saved);
  assert.deepEqual(loadPlayerSession(storage, 'ABC234'), saved);
});

test('invalid or missing saved session is rejected safely', () => {
  const storage = { getItem() { return '{not-json'; } };
  assert.equal(loadPlayerSession(storage, 'ABC234'), null);
});

test('rate-limit keys are stable hashes and do not expose the source IP', () => {
  const request = new Request('https://gatherplay.test/api/rooms', {
    headers: { 'x-real-ip': '203.0.113.10' }
  });
  const first = getRateLimitClientKey(request);
  const second = getRateLimitClientKey(request);
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first.includes('203.0.113.10'), false);
});

test('rate-limit keys ignore spoofable forwarded-for when trusted real-ip exists', () => {
  const a = new Request('https://gatherplay.test/api/rooms', {
    headers: { 'x-real-ip': '203.0.113.10', 'x-forwarded-for': '198.51.100.9' }
  });
  const b = new Request('https://gatherplay.test/api/rooms', {
    headers: { 'x-real-ip': '203.0.113.10', 'x-forwarded-for': '192.0.2.99' }
  });
  assert.equal(getRateLimitClientKey(a), getRateLimitClientKey(b));
});

test('active player cards use responsive but reduced polling', () => {
  assert.equal(getPlayerPollIntervalMs('ACTIVE'), 5000);
});

test('lobby, paused, and ended rooms use progressively slower polling', () => {
  assert.equal(getPlayerPollIntervalMs('LOBBY'), 10000);
  assert.equal(getPlayerPollIntervalMs('PAUSED'), 15000);
  assert.equal(getPlayerPollIntervalMs('ENDED'), 30000);
});
