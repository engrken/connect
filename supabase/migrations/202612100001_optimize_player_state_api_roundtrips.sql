-- Consolidate the hot mobile player-state and square-mark paths into single RPCs.
-- Each RPC is server-only and validates the room-bound hashed session token.

create or replace function public.get_player_state(
  p_room_code text,
  p_session_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state jsonb;
begin
  if p_room_code !~ '^[A-HJ-NP-Z2-9]{6}$'
     or p_session_token_hash !~ '^[a-f0-9]{64}$' then
    return null;
  end if;

  select jsonb_build_object(
    'room', jsonb_build_object(
      'code', r.code,
      'eventName', r.event_name,
      'status', r.status,
      'maxWinners', r.max_winners
    ),
    'player', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'codeDigit', p.code_digit
    ),
    'card', pc.grid,
    'completedSquares', coalesce(pc.completed_squares, '{}'::jsonb),
    'winner', (
      select jsonb_build_object(
        'id', w.id,
        'status', w.status,
        'win_type', w.win_type
      )
      from public.winners w
      where w.room_id = r.id and w.player_id = p.id
      order by w.validated_at desc
      limit 1
    )
  )
  into v_state
  from public.rooms r
  join public.players p on p.room_id = r.id
  join public.player_cards pc on pc.player_id = p.id
  where r.code = p_room_code
    and p.session_token_hash = p_session_token_hash
  limit 1;

  return v_state;
end;
$$;

create or replace function public.submit_player_square_mark(
  p_room_code text,
  p_session_token_hash text,
  p_square_index integer,
  p_target_code char(4)
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_player_id uuid;
begin
  if p_room_code !~ '^[A-HJ-NP-Z2-9]{6}$'
     or p_session_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'PLAYER_SESSION_INVALID' using errcode = '28000';
  end if;

  select p.id into v_player_id
  from public.rooms r
  join public.players p on p.room_id = r.id
  where r.code = p_room_code
    and p.session_token_hash = p_session_token_hash
  limit 1;

  if v_player_id is null then
    raise exception 'PLAYER_SESSION_INVALID' using errcode = '28000';
  end if;

  return public.submit_square_mark(
    v_player_id,
    p_square_index,
    p_target_code
  );
end;
$$;

revoke all on function public.get_player_state(text, text)
  from public, anon, authenticated;
grant execute on function public.get_player_state(text, text)
  to service_role;

revoke all on function public.submit_player_square_mark(text, text, integer, char)
  from public, anon, authenticated;
grant execute on function public.submit_player_square_mark(text, text, integer, char)
  to service_role;
