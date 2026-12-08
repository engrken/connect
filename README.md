# GatherPlay

Original group-game platform. Human Bingo is the first playable game. Draw Me, Built Different, and Ultimate Quiz remain teasers only.

## Multiplayer architecture

Human Bingo rooms are persisted in a dedicated Neon Postgres database. The Next.js API owns room creation, joining, player sessions, card marks, bingo claims, and host controls. Clients poll the room endpoint every 2.5 seconds for cross-device synchronization, avoiding a requirement for long-lived WebSocket connections.

Room/player sessions use opaque random tokens in HTTP-only, same-site cookies. Only a SHA-256 hash of each token is stored in Postgres. Players only receive their own bingo card; the host receives player check-in and claim status. Bingo claims are verified on the server.

## Setup

1. Provision a dedicated Neon project for GatherPlay in the Vercel Marketplace and connect it to the `gatherplay` Vercel project for Production, Preview, and Development.
2. Ensure the Vercel integration supplies `DATABASE_URL` (or configure `NEON_DATABASE_URL`) as a server-only environment variable. Do not expose it with a `NEXT_PUBLIC_` prefix.
3. Run [db/schema.sql](db/schema.sql) once in the GatherPlay database's SQL editor.
4. Redeploy the Vercel project after the environment variable and schema are ready.
5. Check `/api/health`; it should return HTTP 200 with `{"ready":true,"database":"connected"}`.

Rooms expire after 24 hours. GatherPlay runs independently of SAGA, CLEAR, and other systems.

## Stack

Next.js, React, TypeScript, Postgres.js, Neon Postgres, and Vercel.
