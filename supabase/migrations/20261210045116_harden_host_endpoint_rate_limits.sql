-- Harden public host endpoints and index the hot player-session lookup path.
create table if not exists public.api_rate_limits (
  bucket text not null check (bucket in ('host-pin', 'room-create')),
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (bucket, key_hash)
);

comment on table public.api_rate_limits is
  'Hashed client-IP rate-limit counters for public GatherPlay host endpoints; raw IP addresses are never stored.';

create index if not exists api_rate_limits_updated_at_idx
  on public.api_rate_limits(updated_at);
create unique index if not exists players_session_token_hash_uidx
  on public.players(session_token_hash);
create index if not exists winners_player_id_idx
  on public.winners(player_id);

create or replace function public.consume_api_rate_limit(
  p_bucket text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if p_bucket not in ('host-pin', 'room-create')
     or p_key_hash !~ '^[a-f0-9]{64}$'
     or p_limit < 1 or p_limit > 100
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'INVALID_RATE_LIMIT_ARGUMENTS' using errcode = '22023';
  end if;

  insert into public.api_rate_limits (
    bucket, key_hash, window_started_at, request_count, updated_at
  )
  values (p_bucket, p_key_hash, now(), 1, now())
  on conflict (bucket, key_hash) do update
  set
    window_started_at = case
      when public.api_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
      then now()
      else public.api_rate_limits.window_started_at
    end,
    request_count = case
      when public.api_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
      then 1
      else least(p_limit + 1, public.api_rate_limits.request_count + 1)
    end,
    updated_at = now()
  returning request_count into v_count;

  if random() < 0.01 then
    delete from public.api_rate_limits
    where updated_at < now() - interval '2 days';
  end if;
  return v_count <= p_limit;
end;
$$;

alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from public, anon, authenticated;
grant all on public.api_rate_limits to service_role;
revoke all on function public.consume_api_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text, text, integer, integer)
  to service_role;
