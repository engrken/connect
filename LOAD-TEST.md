# GatherPlay 90-player Preview load test

This script tests the authenticated player-state endpoint with up to 150 synthetic players. It is a Preview-only diagnostic, not a substitute for a real phone/projector rehearsal.

## Preparation

1. Deploy and verify the latest GatherPlay Preview.
2. Open its Host Access screen and create a **temporary, empty room** with the host PIN.
3. Copy the six-character room code. Keep the Preview URL and room PIN private.
4. From a workstation with Node.js 22+, check out the feature branch and run `npm install`.

## Run from Windows PowerShell

```powershell
$env:GATHERPLAY_BASE_URL = "https://YOUR-UNIQUE-PREVIEW.vercel.app"
$env:GATHERPLAY_TEST_ROOM_CODE = "ABC234"
$env:HOST_PASSCODE = "1234"
$env:GATHERPLAY_LOAD_TEST_CONFIRM = "PREVIEW_ONLY"
$env:LOAD_TEST_PLAYERS = "90"
$env:LOAD_TEST_DURATION_SECONDS = "60"
$env:LOAD_TEST_INTERVAL_MS = "5000"

npm run loadtest
```

Do not use a production domain or a room containing real attendees. The script explicitly blocks the known production aliases and requires the `PREVIEW_ONLY` confirmation.

## What it does

- Verifies the host PIN and obtains the temporary host session cookie.
- Joins the configured number of uniquely named synthetic players in small batches.
- Starts the round after all players have joined.
- Polls each authenticated player's own state endpoint at the configured interval.
- Reports request success/failure counts, requests per second, and average / p50 / p95 / maximum latency.
- Removes the synthetic players and resets the room to the lobby in a cleanup step.

The script does not mark squares or create winner claims. If interrupted forcibly (for example, Ctrl+C or workstation shutdown), some temporary players may remain; remove them from Host Control before reusing the room.

## Interpretation

For 90 players at a 5-second interval, expect approximately 18 player-state requests per second, plus host and Big Screen activity. Treat the measured p95 latency and failure rate as diagnostics; test again over the same Wi-Fi / mobile network expected at the event. A clean synthetic test does not prove coverage of weak mobile connections, real browser suspension, QR scanning, or Realtime display behavior.
