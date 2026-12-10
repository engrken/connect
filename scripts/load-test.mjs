import { performance } from 'node:perf_hooks';

const baseUrlValue = process.env.GATHERPLAY_BASE_URL;
const roomCode = (process.env.GATHERPLAY_TEST_ROOM_CODE || '').trim().toUpperCase();
const hostPin = process.env.HOST_PASSCODE;
const confirmation = process.env.GATHERPLAY_LOAD_TEST_CONFIRM;

if (!baseUrlValue || !roomCode || !hostPin) {
  throw new Error('Set GATHERPLAY_BASE_URL, GATHERPLAY_TEST_ROOM_CODE, and HOST_PASSCODE before running the load test.');
}
if (confirmation !== 'PREVIEW_ONLY') {
  throw new Error('Set GATHERPLAY_LOAD_TEST_CONFIRM=PREVIEW_ONLY to confirm this is an intentional Preview-only test.');
}
if (!/^[A-HJ-NP-Z2-9]{6}$/.test(roomCode)) {
  throw new Error('GATHERPLAY_TEST_ROOM_CODE must be a valid six-character room code.');
}

const baseUrl = new URL(baseUrlValue);
if (baseUrl.protocol !== 'https:' || !baseUrl.hostname.endsWith('.vercel.app')) {
  throw new Error('The load test only accepts an HTTPS Vercel Preview URL.');
}
const blockedHosts = new Set([
  'gatherplay-kentbsece-7567.vercel.app',
  'gatherplay-git-main-kentbsece-7567.vercel.app',
  'ececonnect.vercel.app'
]);
if (blockedHosts.has(baseUrl.hostname)) {
  throw new Error('Production or shared production aliases are blocked. Use a unique Preview deployment URL.');
}

const playerCount = Math.min(150, Math.max(2, Number(process.env.LOAD_TEST_PLAYERS || 90)));
const durationSeconds = Math.min(600, Math.max(15, Number(process.env.LOAD_TEST_DURATION_SECONDS || 60)));
const pollIntervalMs = Math.min(30000, Math.max(1000, Number(process.env.LOAD_TEST_INTERVAL_MS || 5000)));
const joinConcurrency = Math.min(20, Math.max(1, Number(process.env.LOAD_TEST_JOIN_CONCURRENCY || 10)));
const timeoutMs = 15000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestJson(path, options = {}) {
  const response = await fetch(new URL(path, baseUrl), {
    ...options,
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 300) };
  }
  return { response, data };
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(1));
}

async function runBatches(items, concurrency, worker) {
  const results = [];
  for (let index = 0; index < items.length; index += concurrency) {
    const batch = items.slice(index, index + concurrency);
    results.push(...await Promise.all(batch.map(worker)));
  }
  return results;
}

async function hostAction(cookie, action, extra = {}) {
  const result = await requestJson('/api/rooms/' + roomCode + '/control', {
    method: 'POST',
    headers: { Cookie: cookie },
    body: JSON.stringify({ action, ...extra })
  });
  if (!result.response.ok) {
    throw new Error('Host action "' + action + '" failed with HTTP ' + result.response.status + ': ' + (result.data.error || 'unknown error'));
  }
  return result.data;
}

let hostCookie = '';
const players = [];
let cleanupFailures = 0;
let primaryError = null;

try {
  console.log('GatherPlay Preview load test');
  console.log('URL: ' + baseUrl.origin);
  console.log('Room: ' + roomCode);
  console.log('Players: ' + playerCount + ' | Duration: ' + durationSeconds + 's | Poll interval: ' + pollIntervalMs + 'ms');

  const verification = await requestJson('/api/rooms/' + roomCode + '/host/verify', {
    method: 'POST',
    body: JSON.stringify({ pin: hostPin })
  });
  if (!verification.response.ok) {
    throw new Error('Host PIN verification failed with HTTP ' + verification.response.status + ': ' + (verification.data.error || 'unknown error'));
  }
  const setCookie = verification.response.headers.get('set-cookie') || '';
  hostCookie = setCookie.split(';')[0];
  if (!hostCookie || !hostCookie.includes('=')) {
    throw new Error('The host verification response did not include a session cookie.');
  }

  const joinStartedAt = performance.now();
  const joinResults = await runBatches(
    Array.from({ length: playerCount }, (_, index) => index + 1),
    joinConcurrency,
    async (number) => {
      const name = 'Load Test Player ' + String(number).padStart(3, '0');
      const result = await requestJson('/api/rooms/' + roomCode + '/join', {
        method: 'POST',
        body: JSON.stringify({ name })
      });
      if (!result.response.ok || !result.data.player?.id || !result.data.sessionToken) {
        return { ok: false, name, status: result.response.status, error: result.data.error || 'invalid join response' };
      }
      players.push({
        id: result.data.player.id,
        token: result.data.sessionToken,
        name
      });
      return { ok: true };
    }
  );
  const joined = joinResults.filter((result) => result.ok).length;
  console.log('Join setup: ' + joined + '/' + playerCount + ' players in ' + ((performance.now() - joinStartedAt) / 1000).toFixed(1) + 's');
  if (joined !== playerCount) {
    const failures = joinResults.filter((result) => !result.ok).slice(0, 5);
    throw new Error('Only ' + joined + '/' + playerCount + ' players joined. First failures: ' + JSON.stringify(failures));
  }

  await hostAction(hostCookie, 'start');
  console.log('Room started. Beginning authenticated player-state polling.');

  const latencies = [];
  const failures = [];
  let successfulRequests = 0;
  let totalRequests = 0;
  let rounds = 0;
  const testStartedAt = performance.now();
  const deadline = Date.now() + durationSeconds * 1000;

  while (Date.now() < deadline) {
    const roundStartedAt = performance.now();
    const results = await Promise.all(players.map(async (player) => {
      const started = performance.now();
      try {
        const result = await requestJson('/api/rooms/' + roomCode + '/player', {
          headers: { Authorization: 'Bearer ' + player.token }
        });
        const latency = performance.now() - started;
        if (result.response.ok) {
          return { ok: true, latency };
        }
        return { ok: false, latency, status: result.response.status, error: result.data.error || 'HTTP error', player: player.name };
      } catch (error) {
        return { ok: false, latency: performance.now() - started, error: error instanceof Error ? error.message : 'network error', player: player.name };
      }
    }));

    for (const result of results) {
      totalRequests++;
      latencies.push(result.latency);
      if (result.ok) successfulRequests++;
      else if (failures.length < 20) failures.push(result);
    }
    rounds++;
    const wait = pollIntervalMs - (performance.now() - roundStartedAt);
    if (wait > 0 && Date.now() < deadline) await sleep(wait);
  }

  const elapsedSeconds = (performance.now() - testStartedAt) / 1000;
  const average = latencies.length
    ? Number((latencies.reduce((sum, value) => sum + value, 0) / latencies.length).toFixed(1))
    : 0;
  const summary = {
    targetPlayers: playerCount,
    joinedPlayers: joined,
    pollingIntervalMs: pollIntervalMs,
    durationSeconds: Number(elapsedSeconds.toFixed(1)),
    pollRounds: rounds,
    requests: totalRequests,
    successfulRequests,
    failedRequests: totalRequests - successfulRequests,
    requestsPerSecond: Number((totalRequests / Math.max(elapsedSeconds, 0.001)).toFixed(2)),
    latencyMs: {
      average,
      p50: percentile(latencies, 0.50),
      p95: percentile(latencies, 0.95),
      max: Number(Math.max(0, ...latencies).toFixed(1))
    },
    sampleFailures: failures
  };
  console.log('LOAD TEST RESULT');
  console.log(JSON.stringify(summary, null, 2));
  if (summary.failedRequests > 0) {
    primaryError = new Error('The load test recorded ' + summary.failedRequests + ' failed state requests.');
  }
} catch (error) {
  primaryError = error instanceof Error ? error : new Error(String(error));
  console.error('LOAD TEST ERROR: ' + primaryError.message);
} finally {
  if (hostCookie) {
    console.log('Cleaning up ' + players.length + ' temporary players...');
    await runBatches(players, 10, async (player) => {
      try {
        await hostAction(hostCookie, 'remove_player', { playerId: player.id });
        return true;
      } catch (error) {
        cleanupFailures++;
        console.error('Cleanup failed for ' + player.name + ': ' + (error instanceof Error ? error.message : 'unknown error'));
        return false;
      }
    });
    try {
      await hostAction(hostCookie, 'reset');
    } catch (error) {
      cleanupFailures++;
      console.error('Final room reset failed: ' + (error instanceof Error ? error.message : 'unknown error'));
    }
    console.log('Cleanup complete. Room is returned to the lobby; temporary players removed: ' + (players.length - cleanupFailures));
  } else if (players.length) {
    cleanupFailures += players.length;
    console.error('No host session cookie was available; temporary players could not be removed automatically.');
  }
}

if (cleanupFailures > 0 && !primaryError) {
  primaryError = new Error('Load test completed, but cleanup had ' + cleanupFailures + ' failures.');
}
if (primaryError) {
  process.exitCode = 1;
} else {
  console.log('Load test completed without request or cleanup failures.');
}
