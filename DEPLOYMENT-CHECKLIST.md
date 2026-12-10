# GatherPlay Deployment Verification

This checklist is for the Human Bingo event release. A successful build is not, by itself, proof that the live database connection or the full cross-device workflow is ready.

## Environment variables

Configure these on the GatherPlay Vercel project:

- `NEXT_PUBLIC_SUPABASE_URL`: the GatherPlay Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the project's publishable key; this is browser-visible.
- `SUPABASE_SERVICE_ROLE_KEY`: the project's server-only Secret API key (new-format `sb_secret_...` keys are supported by the server client). Mark it sensitive and configure Preview and Production. Never expose it through a `NEXT_PUBLIC_` variable.
- `HOST_PASSCODE`: the host access PIN. Keep it server-side and sensitive.

After changing an environment variable, create a fresh deployment so the functions receive the new value.

## Pre-event smoke test

1. Confirm `/api/health` returns HTTP 200 with `{"ready":true,"database":"connected"}`.
2. Sign in to the Host view using the configured PIN.
3. Create a room and confirm the room code and join QR are shown.
4. Open the join URL on a separate device/browser and join as a player.
5. Confirm the player appears on the Host and Big Screen views.
6. Mark a valid player code on the player's card and confirm the card updates.
7. Exercise a row, column, or diagonal bingo; confirm the host can review and accept/reject the claim.
8. Verify pause/resume, player state after refresh, reset, and end-room behavior.

Do not promote the release to Production while the health check or any required smoke-test step fails.

## 90-player event readiness

The application is configured for the event workflow, but the target of 90 simultaneous players is not considered load-tested until a representative concurrent test is completed. Validate API latency, error rate, Supabase database utilization, and Realtime behavior under expected traffic. The three-second player refresh interval can generate roughly 30 player-state requests per second at 90 active players; account for host and Big Screen activity as well.

## Release rule

Keep the feature branch in Preview until the database health check and cross-device smoke test pass. Record the tested deployment commit and timestamp before promoting it.
