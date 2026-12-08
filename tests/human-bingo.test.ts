import test from 'node:test';
import assert from 'node:assert/strict';
import { getWinType, validateSquareMark } from '../lib/bingo';
import { loadPlayerSession, savePlayerSession } from '../lib/session-storage';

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
  // Simulate a new page instance reading the same browser localStorage.
  assert.deepEqual(loadPlayerSession(storage, 'ABC234'), saved);
});

test('invalid or missing saved session is rejected safely', () => {
  const storage = { getItem() { return '{not-json'; } };
  assert.equal(loadPlayerSession(storage, 'ABC234'), null);
});
