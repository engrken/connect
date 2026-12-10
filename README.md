# GatherPlay — Human Bingo first

GatherPlay is an independent group-games platform. **Human Bingo is the only playable game in this release.** Quiz Game, Drawing Battle, and This or That are disabled Coming Soon teasers.

## Three-view architecture

- **/** — Player Join and Host Access
- **/play/[roomCode]** — Mobile player card, four-digit personal code, and match-code modal
- **/host/[roomCode]** — PIN-protected host control, player management, prompts, and winner queue
- **/display/[roomCode]** — 16:9 TV/projector view with QR join code, player count, timer, winners, and live ticker

## Stack

Next.js App Router, TypeScript, Tailwind CSS v4/PostCSS, Supabase Postgres, Supabase Realtime Broadcast, and Vercel.

## Supabase capacity planning

Official Supabase Realtime limits (checked 8 December 2026; limits page updated 4 December 2026):

| Plan | Concurrent connections | Messages per second | Monthly Realtime messages included |
| --- | ---: | ---: | ---: |
| Free | 200 | 100 | 2 million |
| Pro | 500 | 500 | 5 million |

Only the host control panel and Big Screen hold Realtime subscriptions for a room (normally two connections). Mobile player views poll their own authenticated state endpoint every 3 seconds; a player's own mark response returns its updated card immediately. This keeps room-wide broadcasts from fanning out to every phone. One room refresh broadcast is delivered to the host and display subscribers; every delivered event counts as a message. If either Realtime subscriber disconnects, that view also falls back to HTTP polling every 3 seconds. Player polling load is approximately expected_players / 3 requests per second, in addition to host/display reads; load-test this at the event's expected player count.

The expected concurrent player count has not been supplied yet. Plan headroom for player devices plus the host and projector browsers. Do not schedule a Free-plan event at its full 200-connection ceiling; use Pro for an expected crowd near or above that limit. The supplied 60-request/second figure is not a current universal Supabase project Data API limit, so it is not treated as the controlling quota.

References:
- https://supabase.com/docs/guides/realtime/limits
- https://supabase.com/docs/guides/realtime/pricing
- https://supabase.com/docs/guides/realtime/broadcast

## Database setup

1. Create a dedicated Supabase project for GatherPlay. Do not point this app at SAGA, CLEAR, or another application's database.
2. Run the migration at supabase/migrations/202612080001_human_bingo.sql in the Supabase SQL Editor (or apply it with the Supabase CLI).
3. Confirm Supabase Realtime is enabled and permits public Broadcast channels. The app broadcasts only a room-specific refresh hint; private game data remains behind the Next.js API and player/host session checks.
4. Copy the values from .env.example into Vercel Project → Settings → Environment Variables:
   - NEXT_PUBLIC_SUPABASE_URL
   - NEXT_PUBLIC_SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
   - SUPABASE_SERVICE_ROLE_KEY (or a Supabase Secret key; server-only)
   - HOST_PASSCODE (server-only)
5. Deploy the preview, then verify /api/health returns ready: true and database: connected.

The service-role/secret key must never use a NEXT_PUBLIC_ prefix. Anonymous and authenticated browser roles have no direct table grants. Next.js server routes authenticate player bearer tokens or the host HTTP-only cookie before accessing data.

## Game rules and data integrity

- Each player gets a unique four-digit code within a room.
- Every new card contains 24 randomly selected unique prompts plus a FREE center space at index 12.
- Players enter another participant's code to complete a square. Their own code and repeat use of the same other player's code are rejected.
- submit_square_mark(p_player_id, p_square_index, p_target_code) locks the player and room records, checks the match, updates the card, detects rows/columns/diagonals, and inserts a timestamped PENDING winner claim in one database transaction.
- The host approves or rejects claims. Only approved winners show on the public display.
- Player session UUIDs are stored in browser localStorage; only their SHA-256 hashes are stored in Postgres.
- Rooms/prompts/cards are not readable or writable directly by anon/authenticated table clients; server routes use the server-only Supabase key.

## Tests

npm test runs unit tests for row/column/diagonal detection, FREE-center behavior, duplicate-code rejection, self-code rejection, and player-session restoration. Vercel builds run the tests first through the prebuild hook.

Manual checks still required with a real Supabase project and phones:
1. Host creates a room and opens the Big Screen.
2. Two different phones join the same code and receive unique four-digit codes.
3. Each phone marks a square using the other phone's code.
4. Try self-code and duplicate-code submissions; both must be rejected.
5. Complete a real row, approve the claim from Host Control, and confirm the Big Screen updates.
6. Refresh a player phone and confirm the same card/session rehydrates.
7. Disable the phone's network/WebSocket temporarily and confirm three-second polling takes over.
8. Pause, resume, reset, and end the game.

## Offline fallback

Printable paper card: public/human-bingo-printable.html. Print it before the event and keep copies available in case venue internet fails completely.

## Host guide

See HOST-INSTRUCTIONS.md.
