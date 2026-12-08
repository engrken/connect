-- GatherPlay Human Bingo: Supabase Postgres schema, security and atomic marking RPC.
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code varchar(6) not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  event_name text not null default 'Human Bingo' check (char_length(event_name) between 1 and 80),
  status text not null default 'LOBBY' check (status in ('LOBBY','ACTIVE','PAUSED','ENDED')),
  passcode text not null,
  host_session_token_hash text,
  max_winners integer not null default 3 check (max_winners between 1 and 25),
  started_at timestamptz,
  paused_at timestamptz,
  paused_total_seconds integer not null default 0,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  code_digit char(4) not null check (code_digit ~ '^[0-9]{4}$'),
  session_token_hash text not null,
  created_at timestamptz not null default now(),
  unique (room_id, code_digit),
  unique (id, room_id)
);

create table if not exists public.prompts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade,
  text text not null check (char_length(text) between 4 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.player_cards (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null unique references public.players(id) on delete cascade,
  grid jsonb not null check (jsonb_typeof(grid) = 'array' and jsonb_array_length(grid) = 25),
  completed_squares jsonb not null default '{}'::jsonb check (jsonb_typeof(completed_squares) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.winners (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  win_type text not null check (win_type in ('row','column','diagonal')),
  validated_at timestamptz not null default now(),
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  reviewed_at timestamptz,
  unique (id, room_id)
);

create index if not exists players_room_created_idx on public.players(room_id, created_at);
create unique index if not exists players_unique_name_per_room on public.players(room_id, lower(name));
create index if not exists prompts_room_idx on public.prompts(room_id);
create index if not exists winners_room_order_idx on public.winners(room_id, validated_at);
create unique index if not exists winners_one_live_claim_per_player
  on public.winners(room_id, player_id) where status in ('PENDING','APPROVED');

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists rooms_set_updated_at on public.rooms;
create trigger rooms_set_updated_at before update on public.rooms
for each row execute function public.set_updated_at();

drop trigger if exists cards_set_updated_at on public.player_cards;
create trigger cards_set_updated_at before update on public.player_cards
for each row execute function public.set_updated_at();

-- Only server-side service_role may call this function. The Next.js API authenticates
-- the player's bearer token before invoking it. The row lock makes uniqueness and
-- win detection atomic even when the player taps twice or submits concurrent requests.
create or replace function public.submit_square_mark(
  p_player_id uuid,
  p_square_index integer,
  p_target_code char(4)
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room_id uuid;
  v_own_code char(4);
  v_room_status text;
  v_max_winners integer;
  v_card_id uuid;
  v_completed jsonb;
  v_target_player_id uuid;
  v_win_type text;
  v_winner_id uuid;
  v_row integer;
  v_col integer;
  v_count integer;
  v_winner_count integer;
  v_has_live_claim boolean := false;
  v_claim_created boolean := false;
begin
  if p_square_index < 0 or p_square_index > 24 or p_square_index = 12 then
    raise exception 'INVALID_SQUARE' using errcode = '22023';
  end if;

  select p.room_id, p.code_digit, r.status, r.max_winners
    into v_room_id, v_own_code, v_room_status, v_max_winners
  from public.players p
  join public.rooms r on r.id = p.room_id
  where p.id = p_player_id
  for update of p, r;

  if v_room_id is null then
    raise exception 'PLAYER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_room_status <> 'ACTIVE' then
    raise exception 'GAME_NOT_ACTIVE' using errcode = '55000';
  end if;
  if p_target_code = v_own_code then
    raise exception 'CANNOT_USE_OWN_CODE' using errcode = '22023';
  end if;

  select id into v_target_player_id
  from public.players
  where room_id = v_room_id and code_digit = p_target_code;

  if v_target_player_id is null then
    raise exception 'TARGET_CODE_NOT_FOUND' using errcode = 'P0002';
  end if;

  select id, completed_squares into v_card_id, v_completed
  from public.player_cards
  where player_id = p_player_id
  for update;

  if v_card_id is null then
    raise exception 'PLAYER_CARD_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_completed ? p_square_index::text then
    raise exception 'SQUARE_ALREADY_COMPLETED' using errcode = '23505';
  end if;

  if exists (
    select 1
    from jsonb_each(v_completed) as item(square_index, value)
    where item.value ->> 'target_code' = p_target_code::text
  ) then
    raise exception 'TARGET_CODE_ALREADY_USED' using errcode = '23505';
  end if;

  v_completed := jsonb_set(
    v_completed,
    array[p_square_index::text],
    jsonb_build_object(
      'target_code', p_target_code::text,
      'matched_player_id', v_target_player_id,
      'matched_at', now()
    ),
    true
  );

  update public.player_cards
  set completed_squares = v_completed
  where id = v_card_id;

  -- Rows
  for v_row in 0..4 loop
    select count(*) into v_count
    from generate_series(0,4) as n(col_index)
    where v_completed ? (v_row * 5 + n.col_index)::text;
    if v_count = 5 then
      v_win_type := 'row';
      exit;
    end if;
  end loop;

  -- Columns
  if v_win_type is null then
    for v_col in 0..4 loop
      select count(*) into v_count
      from generate_series(0,4) as n(row_index)
      where v_completed ? (n.row_index * 5 + v_col)::text;
      if v_count = 5 then
        v_win_type := 'column';
        exit;
      end if;
    end loop;
  end if;

  -- Main diagonals
  if v_win_type is null
    and v_completed ?& array['0','6','12','18','24'] then
    v_win_type := 'diagonal';
  end if;
  if v_win_type is null
    and v_completed ?& array['4','8','12','16','20'] then
    v_win_type := 'diagonal';
  end if;

  if v_win_type is not null then
    select count(*) into v_winner_count
    from public.winners
    where room_id = v_room_id and status in ('PENDING','APPROVED');

    select exists (
      select 1 from public.winners
      where room_id = v_room_id and player_id = p_player_id
        and status in ('PENDING','APPROVED')
    ) into v_has_live_claim;

    if v_winner_count < v_max_winners and not v_has_live_claim then
      insert into public.winners(room_id, player_id, win_type, validated_at, status)
      values (v_room_id, p_player_id, v_win_type, clock_timestamp(), 'PENDING')
      returning id into v_winner_id;
      v_claim_created := true;
    end if;
  end if;

  return jsonb_build_object(
    'success', true,
    'completed_squares', v_completed,
    'win_type', v_win_type,
    'winner_id', v_winner_id,
    'claim_created', v_claim_created,
    'already_claimed', v_has_live_claim,
    'winner_limit_reached', v_win_type is not null and not v_claim_created and not v_has_live_claim and v_winner_count >= v_max_winners
  );
end;
$$;


-- Reset a room atomically while preserving the current player list and cards.
create or replace function public.host_reset_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_player record;
  v_grid jsonb;
  v_player_count integer;
begin
  perform 1 from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND' using errcode = 'P0002'; end if;

  update public.rooms
  set status = 'LOBBY', started_at = null, paused_at = null,
      paused_total_seconds = 0, ended_at = null
  where id = p_room_id;

  for v_player in select id from public.players where room_id = p_room_id loop
    select jsonb_agg(prompt_row.prompt order by prompt_row.shuffle_order) into v_grid
    from (
      select jsonb_build_object('id', id, 'text', text) as prompt, random() as shuffle_order
      from public.prompts
      where room_id is null or room_id = p_room_id
      order by random()
      limit 24
    ) prompt_row;
    if coalesce(jsonb_array_length(v_grid), 0) < 24 then
      raise exception 'NOT_ENOUGH_PROMPTS' using errcode = '55000';
    end if;
    v_grid := jsonb_insert(v_grid, '{12}', '{"free":true,"text":"FREE"}'::jsonb);
    update public.player_cards
    set grid = v_grid,
        completed_squares = jsonb_build_object('12', jsonb_build_object('free', true))
    where player_id = v_player.id;
  end loop;

  delete from public.winners where room_id = p_room_id;
end;
$fn$;

-- Start the round atomically and deal final cards after host prompt edits.
create or replace function public.host_start_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $start$
declare
  v_room_status text;
  v_player record;
  v_grid jsonb;
begin
  select status into v_room_status
  from public.rooms where id = p_room_id for update;
  if v_room_status is null then raise exception 'ROOM_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_room_status <> 'LOBBY' then raise exception 'ROOM_NOT_IN_LOBBY' using errcode = '55000'; end if;

  for v_player in select id from public.players where room_id = p_room_id loop
    select jsonb_agg(prompt_row.prompt) into v_grid
    from (
      select jsonb_build_object('id', id, 'text', text) as prompt
      from public.prompts
      where room_id is null or room_id = p_room_id
      order by random()
      limit 24
    ) prompt_row;
    if coalesce(jsonb_array_length(v_grid), 0) < 24 then
      raise exception 'NOT_ENOUGH_PROMPTS' using errcode = '55000';
    end if;
    v_grid := jsonb_insert(v_grid, '{12}', '{"free":true,"text":"FREE"}'::jsonb);
    update public.player_cards
    set grid = v_grid,
        completed_squares = jsonb_build_object('12', jsonb_build_object('free', true))
    where player_id = v_player.id;
  end loop;

  update public.rooms
  set status = 'ACTIVE', started_at = clock_timestamp(), paused_at = null,
      paused_total_seconds = 0, ended_at = null
  where id = p_room_id;
end;
$start$;

-- Winner review is serialized by locking the room so the max winner count cannot be exceeded.
create or replace function public.host_review_winner(
  p_room_id uuid,
  p_winner_id uuid,
  p_decision text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $review$
declare
  v_max_winners integer;
  v_status text;
  v_approved_count integer;
begin
  if p_decision not in ('APPROVED','REJECTED') then
    raise exception 'INVALID_WINNER_DECISION' using errcode = '22023';
  end if;

  select max_winners into v_max_winners
  from public.rooms where id = p_room_id for update;
  if v_max_winners is null then raise exception 'ROOM_NOT_FOUND' using errcode = 'P0002'; end if;

  select status into v_status
  from public.winners
  where id = p_winner_id and room_id = p_room_id
  for update;
  if v_status is distinct from 'PENDING' then
    raise exception 'WINNER_NOT_PENDING' using errcode = '55000';
  end if;

  if p_decision = 'APPROVED' then
    select count(*) into v_approved_count
    from public.winners
    where room_id = p_room_id and status = 'APPROVED';
    if v_approved_count >= v_max_winners then
      raise exception 'WINNER_LIMIT_REACHED' using errcode = '54000';
    end if;
  end if;

  update public.winners
  set status = p_decision, reviewed_at = clock_timestamp()
  where id = p_winner_id and room_id = p_room_id and status = 'PENDING';
end;
$review$;

alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.prompts enable row level security;
alter table public.player_cards enable row level security;
alter table public.winners enable row level security;

-- No anonymous or authenticated browser table access. Next.js routes use the
-- server-only Supabase secret/service-role key and enforce room/player sessions.
revoke all on public.rooms, public.players, public.prompts, public.player_cards, public.winners from anon, authenticated;
grant all on public.rooms, public.players, public.prompts, public.player_cards, public.winners to service_role;
revoke all on function public.submit_square_mark(uuid, integer, char) from public, anon, authenticated;
grant execute on function public.submit_square_mark(uuid, integer, char) to service_role;
revoke all on function public.host_reset_room(uuid) from public, anon, authenticated;
grant execute on function public.host_reset_room(uuid) to service_role;
revoke all on function public.host_start_room(uuid) from public, anon, authenticated;
grant execute on function public.host_start_room(uuid) to service_role;
revoke all on function public.host_review_winner(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.host_review_winner(uuid, uuid, text) to service_role;

-- Add global, non-sensitive starter prompts (idempotent).
insert into public.prompts(room_id, text)
select null, seed.text
from (values
 ('Has visited Boracay'),
 ('Speaks three or more languages'),
 ('Plays a musical instrument'),
 ('Can cook a favorite dish from scratch'),
 ('Has a pet at home'),
 ('Has joined a fun run'),
 ('Enjoys singing karaoke'),
 ('Has travelled to another country'),
 ('Can recommend a good book'),
 ('Has tried scuba diving or snorkeling'),
 ('Can solve a Rubik''s Cube'),
 ('Has learned a new skill this year'),
 ('Prefers mountains to the beach'),
 ('Has planted a tree'),
 ('Can draw a cartoon'),
 ('Has watched the same movie more than three times'),
 ('Enjoys board games'),
 ('Has won a raffle or contest'),
 ('Can whistle a tune'),
 ('Has gone camping'),
 ('Has attended a live concert'),
 ('Knows a dance move'),
 ('Has helped organize an event'),
 ('Can name five superhero movies'),
 ('Enjoys spicy food'),
 ('Has a collection of something interesting'),
 ('Can play chess'),
 ('Has visited five or more provinces'),
 ('Is an early riser'),
 ('Prefers tea over coffee'),
 ('Has baked bread or a cake'),
 ('Has been on a boat this year'),
 ('Has tried a food they could not pronounce'),
 ('Has a hidden talent'),
 ('Can name all seven days in reverse'),
 ('Has volunteered for a community activity'),
 ('Enjoys public speaking'),
 ('Has taken a sunrise photo'),
 ('Has a favorite comfort food'),
 ('Can recommend a local tourist spot'),
 ('Has attended a workshop this year'),
 ('Has completed a puzzle with 500+ pieces'),
 ('Can speak a local dialect'),
 ('Has a memorable travel story'),
 ('Has tried a new hobby recently')
) as seed(text)
where not exists (
  select 1 from public.prompts existing
  where existing.room_id is null and lower(existing.text) = lower(seed.text)
);
