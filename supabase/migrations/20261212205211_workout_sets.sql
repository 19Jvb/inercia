-- Phase 11 (T40): training sets, a description and a weekly target per habit, and the bot functions for them.
-- Same security model as the rest of the project: RLS with one policy per operation, explicit grants, and narrow
-- security definer functions for the bot (secret first, user from the chat's link, owner checked on every habit).

-- One row per set (exercise × reps × kg) of a habit on a day. Independent from check_ins: logging sets does not mark
-- the day and unmarking it does not delete them. Deleting the habit (or the user) deletes its sets.
-- The exercise is free text, grouped and compared case-insensitively (lower(exercise)), hence the index. It starts
-- with habit_id: every read is for one habit (which already means one user) and so is the cascade from habits.
-- kg allows decimals and 0 (bodyweight).
create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  exercise text not null check (char_length(exercise) between 1 and 60 and exercise = btrim(exercise)),
  reps integer not null check (reps between 1 and 1000),
  kg numeric(6, 2) not null check (kg between 0 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists workout_sets_habit_id_lower_exercise_day_idx
  on public.workout_sets (habit_id, lower(exercise), day desc);

-- Like check_ins: no update grant and no update policy. A wrong set is deleted and logged again.
revoke all on table public.workout_sets from anon, authenticated;
grant select, insert, delete on table public.workout_sets to authenticated;

alter table public.workout_sets enable row level security;

drop policy if exists "workout_sets_select_own" on public.workout_sets;
create policy "workout_sets_select_own" on public.workout_sets
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- The same conditions as check_ins_insert_own (security_limits.sql): the habit is the user's and the day goes from
-- 2000-01-01 (EARLIEST_DAY in src/lib/dates.ts) to tomorrow in UTC. The exact day (the user's today) is the server's.
drop policy if exists "workout_sets_insert_own" on public.workout_sets;
create policy "workout_sets_insert_own" on public.workout_sets
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = (select auth.uid())
    )
    and day between date '2000-01-01' and (pg_catalog.now() at time zone 'UTC')::date + 1
  );

drop policy if exists "workout_sets_delete_own" on public.workout_sets;
create policy "workout_sets_delete_own" on public.workout_sets
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Quota: at most 100 sets per habit and day, the same pattern as private.habits_limit (security_limits.sql). The app
-- tells this error apart by its code, check_violation (23514), and its message, 'Set limit reached': a check of the
-- table never gets that message.
create or replace function private.workout_sets_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A row in someone else's name is left to RLS (42501), and with no session there is no limit (trusted), as in
  -- habits_limit. The bot's functions run with no session, so they check the limit themselves (telegram_add_sets).
  if new.user_id is distinct from auth.uid() then
    return new;
  end if;

  -- Two inserts at the same time would both count 99 and both pass: the second waits here until the first commits,
  -- and its count (a new statement, read committed) then sees those rows. Same per-user key as habits_limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));

  -- Only the caller's own rows: this trigger runs ahead of the policies, so counting by habit alone would tell the
  -- caller whether someone else's habit (by its id) has 100 sets that day. A multi-row insert also counts the rows
  -- it has already added.
  if (
    select pg_catalog.count(*) from public.workout_sets s
    where s.user_id = new.user_id and s.habit_id = new.habit_id and s.day = new.day
  ) >= 100 then
    raise exception 'Set limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function private.workout_sets_limit() from public, anon, authenticated;

create or replace trigger workout_sets_limit
  before insert on public.workout_sets
  for each row execute function private.workout_sets_limit();

-- An optional description (no empty string: empty is null, which the app and the bot normalize) and a weekly target
-- of 1 to 7 days. Existing habits get 7 and no description, so nothing changes for them.
alter table public.habits
  add column if not exists description text
    check (char_length(description) between 1 and 280 and description = btrim(description)),
  add column if not exists weekly_target smallint not null default 7
    check (weekly_target between 1 and 7);

-- A table-level revoke also drops the column grants, so the update grant ends up exactly these four columns.
revoke update on table public.habits from authenticated;
grant update (name, color, description, weekly_target) on table public.habits to authenticated;

-- Two new pending actions, both for one of the user's habits: its new description ('describe') or its sets of today
-- ('sets'). Same shape as 'rename': habit_id set and name null.
alter table private.telegram_pending drop constraint if exists telegram_pending_action_check;
alter table private.telegram_pending drop constraint if exists telegram_pending_check;
alter table private.telegram_pending
  add constraint telegram_pending_action_check
    check (action in ('create', 'rename', 'describe', 'sets')),
  add constraint telegram_pending_check
    check (
      (action = 'create' and habit_id is null)
      or (action in ('rename', 'describe', 'sets') and habit_id is not null and name is null)
    );

-- As in telegram_full.sql, now also with each habit's description and weekly target. The returned columns change,
-- and create or replace cannot do that, so it is dropped and created again with the same grants.
drop function if exists public.telegram_habits(text, bigint);
create function public.telegram_habits(p_secret text, p_chat_id bigint)
returns table (
  habit_id uuid, name text, color text, description text, weekly_target smallint, days date[], today date
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_today date;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id, (pg_catalog.now() at time zone l.tz)::date
  into v_user_id, v_today
  from public.telegram_links l
  where l.chat_id = p_chat_id;

  return query
  select h.id, h.name, h.color, h.description, h.weekly_target,
    array(select c.day from public.check_ins c where c.habit_id = h.id order by c.day),
    v_today
  from public.habits h
  where h.user_id = v_user_id
  order by h.created_at, h.id;
end;
$$;

revoke all on function public.telegram_habits(text, bigint) from public, anon, authenticated;
grant execute on function public.telegram_habits(text, bigint) to anon;

-- Sets the weekly target (1 to 7 days) of one of the linked user's habits.
create or replace function public.telegram_set_weekly_target(
  p_secret text, p_chat_id bigint, p_habit_id uuid, p_target integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id into v_user_id from public.telegram_links l where l.chat_id = p_chat_id;

  if v_user_id is null then
    return 'not_linked';
  end if;

  if not exists (select 1 from public.habits h where h.id = p_habit_id and h.user_id = v_user_id) then
    return 'not_found';
  end if;

  -- «is null» first: «not between» on a null is null, and the if would let it through.
  if p_target is null or p_target not between 1 and 7 then
    return 'invalid';
  end if;

  update public.habits h set weekly_target = p_target where h.id = p_habit_id and h.user_id = v_user_id;

  return 'ok';
end;
$$;

revoke all on function public.telegram_set_weekly_target(text, bigint, uuid, integer) from public, anon, authenticated;
grant execute on function public.telegram_set_weekly_target(text, bigint, uuid, integer) to anon;

-- First step of describing one of the linked user's habits: the next free text is its description.
create or replace function public.telegram_start_describe(p_secret text, p_chat_id bigint, p_habit_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id into v_user_id from public.telegram_links l where l.chat_id = p_chat_id;

  if v_user_id is null then
    return 'not_linked';
  end if;

  if not exists (select 1 from public.habits h where h.id = p_habit_id and h.user_id = v_user_id) then
    return 'not_found';
  end if;

  insert into private.telegram_pending (chat_id, action, habit_id, name, expires_at)
  values (p_chat_id, 'describe', p_habit_id, null, pg_catalog.now() + interval '10 minutes')
  on conflict (chat_id) do update
    set action = excluded.action, habit_id = excluded.habit_id, name = excluded.name, expires_at = excluded.expires_at;

  return 'ok';
end;
$$;

revoke all on function public.telegram_start_describe(text, bigint, uuid) from public, anon, authenticated;
grant execute on function public.telegram_start_describe(text, bigint, uuid) to anon;

-- Second step: p_text without surrounding spaces becomes the pending habit's description; «-» (or nothing) deletes
-- it. Clears what was pending. 'invalid' (no text, or more than 280 characters) keeps it, so the next text tries
-- again; a habit that is gone ('not_found') clears it.
create or replace function public.telegram_describe_habit(p_secret text, p_chat_id bigint, p_text text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_habit_id uuid;
  v_description text := pg_catalog.btrim(p_text);
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id into v_user_id from public.telegram_links l where l.chat_id = p_chat_id;

  if v_user_id is null then
    return 'not_linked';
  end if;

  -- for update: two texts at the same time describe once; the second finds the row gone and gets 'no_pending'.
  select p.habit_id into v_habit_id
  from private.telegram_pending p
  where p.chat_id = p_chat_id and p.action = 'describe' and p.expires_at > pg_catalog.now()
  for update;

  if v_habit_id is null then
    return 'no_pending';
  end if;

  -- Before any 'invalid': a habit that is gone (or not the user's) is 'not_found', whatever the text. for update: it
  -- cannot be deleted between this check and the update below.
  perform 1 from public.habits h where h.id = v_habit_id and h.user_id = v_user_id for update;
  if not found then
    delete from private.telegram_pending p where p.chat_id = p_chat_id;
    return 'not_found';
  end if;

  if p_text is null then
    return 'invalid';
  end if;
  if v_description in ('', '-') then
    v_description := null;
  end if;

  -- The table's check decides what is valid (up to 280 characters).
  begin
    update public.habits h set description = v_description where h.id = v_habit_id and h.user_id = v_user_id;
  exception
    when check_violation then
      return 'invalid';
  end;

  delete from private.telegram_pending p where p.chat_id = p_chat_id;

  return 'ok';
end;
$$;

revoke all on function public.telegram_describe_habit(text, bigint, text) from public, anon, authenticated;
grant execute on function public.telegram_describe_habit(text, bigint, text) to anon;

-- First step of logging sets on one of the linked user's habits: the next free texts are sets, until the pending
-- row expires (renewed by every telegram_add_sets) or something else replaces it.
create or replace function public.telegram_start_sets(p_secret text, p_chat_id bigint, p_habit_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id into v_user_id from public.telegram_links l where l.chat_id = p_chat_id;

  if v_user_id is null then
    return 'not_linked';
  end if;

  if not exists (select 1 from public.habits h where h.id = p_habit_id and h.user_id = v_user_id) then
    return 'not_found';
  end if;

  insert into private.telegram_pending (chat_id, action, habit_id, name, expires_at)
  values (p_chat_id, 'sets', p_habit_id, null, pg_catalog.now() + interval '10 minutes')
  on conflict (chat_id) do update
    set action = excluded.action, habit_id = excluded.habit_id, name = excluded.name, expires_at = excluded.expires_at;

  return 'ok';
end;
$$;

revoke all on function public.telegram_start_sets(text, bigint, uuid) from public, anon, authenticated;
grant execute on function public.telegram_start_sets(text, bigint, uuid) to anon;

-- Logs p_sets (1 to 20) equal sets of p_exercise on the pending habit, on the link's today. All or none: past the
-- limit of 100 sets per habit and day it logs nothing ('limit'). Success renews the pending row for 10 more minutes,
-- so the user can send more lines. 'invalid' and 'limit' keep it as it was; a habit that is gone clears it.
create or replace function public.telegram_add_sets(
  p_secret text, p_chat_id bigint, p_exercise text, p_sets integer, p_reps integer, p_kg numeric
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_today date;
  v_habit_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id, (pg_catalog.now() at time zone l.tz)::date
  into v_user_id, v_today
  from public.telegram_links l
  where l.chat_id = p_chat_id;

  if v_user_id is null then
    return 'not_linked';
  end if;

  -- for update: the texts of one chat are logged one after the other.
  select p.habit_id into v_habit_id
  from private.telegram_pending p
  where p.chat_id = p_chat_id and p.action = 'sets' and p.expires_at > pg_catalog.now()
  for update;

  if v_habit_id is null then
    return 'no_pending';
  end if;

  if not exists (select 1 from public.habits h where h.id = v_habit_id and h.user_id = v_user_id) then
    delete from private.telegram_pending p where p.chat_id = p_chat_id;
    return 'not_found';
  end if;

  -- «is null» first: «not between» on a null is null, and the if would let it through.
  if p_sets is null or p_sets not between 1 and 20 then
    return 'invalid';
  end if;

  -- The workout_sets_limit trigger skips rows whose user is not auth.uid() (null here), so the limit is checked here,
  -- under the same lock: the web and the bot logging at the same time count one after the other.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 0));

  -- Insert first and count after, in one subtransaction: a row the table rejects is 'invalid' before the limit is
  -- looked at, and past the limit the raise rolls the insert back. The table's checks decide what is valid (exercise
  -- of 1 to 60 characters without surrounding spaces, reps of 1 to 1000, kg of 0 to 1000, not null); a kg that does
  -- not even fit numeric(6,2) (numeric_value_out_of_range) is just as invalid.
  begin
    insert into public.workout_sets (habit_id, user_id, day, exercise, reps, kg)
    select v_habit_id, v_user_id, v_today, p_exercise, p_reps, p_kg
    from pg_catalog.generate_series(1, p_sets);

    if (
      select pg_catalog.count(*) from public.workout_sets s
      where s.user_id = v_user_id and s.habit_id = v_habit_id and s.day = v_today
    ) > 100 then
      raise exception 'Set limit reached';
    end if;
  exception
    when check_violation or not_null_violation or numeric_value_out_of_range then
      return 'invalid';
    when raise_exception then
      return 'limit';
  end;

  update private.telegram_pending p
  set expires_at = pg_catalog.now() + interval '10 minutes'
  where p.chat_id = p_chat_id;

  return 'ok';
end;
$$;

revoke all on function public.telegram_add_sets(text, bigint, text, integer, integer, numeric)
  from public, anon, authenticated;
grant execute on function public.telegram_add_sets(text, bigint, text, integer, integer, numeric) to anon;

-- «Deshacer»: deletes the set p_set_id (from telegram_exercise_log) only if it is the linked user's, of the pending
-- habit and of the link's today. By id, so it is idempotent: a double tap deletes it once and the second tap gets
-- 'not_found' (as does a set that does not exist, is gone, or is from another day, habit or user).
create or replace function public.telegram_undo_set(p_secret text, p_chat_id bigint, p_set_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_today date;
  v_habit_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id, (pg_catalog.now() at time zone l.tz)::date
  into v_user_id, v_today
  from public.telegram_links l
  where l.chat_id = p_chat_id;

  if v_user_id is null then
    return 'not_linked';
  end if;

  -- for update: in line with telegram_add_sets, so an undo never runs halfway through a logging.
  select p.habit_id into v_habit_id
  from private.telegram_pending p
  where p.chat_id = p_chat_id and p.action = 'sets' and p.expires_at > pg_catalog.now()
  for update;

  if v_habit_id is null then
    return 'no_pending';
  end if;

  delete from public.workout_sets s
  where s.id = p_set_id and s.user_id = v_user_id and s.habit_id = v_habit_id and s.day = v_today;

  if not found then
    return 'not_found';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.telegram_undo_set(text, bigint, uuid) from public, anon, authenticated;
grant execute on function public.telegram_undo_set(text, bigint, uuid) to anon;

-- Every set of p_exercise (case-insensitive) on the pending habit, oldest first, with its id (for telegram_undo_set)
-- and the link's today: the bot computes today's sets, «la última vez» and the records with the web's functions.
-- No link, nothing pending or no such exercise → no rows.
create or replace function public.telegram_exercise_log(p_secret text, p_chat_id bigint, p_exercise text)
returns table (id uuid, day date, exercise text, reps integer, kg numeric, created_at timestamptz, today date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_today date;
  v_habit_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select l.user_id, (pg_catalog.now() at time zone l.tz)::date
  into v_user_id, v_today
  from public.telegram_links l
  where l.chat_id = p_chat_id;

  select p.habit_id into v_habit_id
  from private.telegram_pending p
  where p.chat_id = p_chat_id and p.action = 'sets' and p.expires_at > pg_catalog.now();

  return query
  select s.id, s.day, s.exercise, s.reps, s.kg, s.created_at, v_today
  from public.workout_sets s
  where s.user_id = v_user_id and s.habit_id = v_habit_id
    and pg_catalog.lower(s.exercise) = pg_catalog.lower(p_exercise)
  order by s.day, s.created_at, s.id;
end;
$$;

revoke all on function public.telegram_exercise_log(text, bigint, text) from public, anon, authenticated;
grant execute on function public.telegram_exercise_log(text, bigint, text) to anon;
