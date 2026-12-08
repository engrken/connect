-- GatherPlay Human Bingo: shared room state for cross-device play.
-- Run once against the dedicated GatherPlay Neon database.

CREATE TABLE IF NOT EXISTS gp_rooms (
  id UUID PRIMARY KEY,
  code VARCHAR(6) NOT NULL UNIQUE,
  title VARCHAR(48) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'playing', 'finished')),
  winner_player_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours')
);

CREATE TABLE IF NOT EXISTS gp_players (
  id UUID PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES gp_rooms(id) ON DELETE CASCADE,
  name VARCHAR(32) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'player'
    CHECK (role IN ('host', 'player')),
  card JSONB NOT NULL,
  marks SMALLINT[] NOT NULL DEFAULT ARRAY[12]::SMALLINT[],
  session_hash CHAR(64) NOT NULL UNIQUE,
  claimed_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gp_rooms_expiry_idx ON gp_rooms (expires_at);
CREATE INDEX IF NOT EXISTS gp_players_room_idx ON gp_players (room_id, joined_at);

-- Keep winner references valid while allowing the room/player tables to be created cleanly.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gp_rooms_winner_player_fk'
  ) THEN
    ALTER TABLE gp_rooms
      ADD CONSTRAINT gp_rooms_winner_player_fk
      FOREIGN KEY (winner_player_id) REFERENCES gp_players(id) ON DELETE SET NULL;
  END IF;
END $$;
