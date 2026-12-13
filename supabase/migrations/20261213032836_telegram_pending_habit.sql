-- The habit of what the chat has pending ('rename', 'describe' or 'sets'), so the bot can show that habit's menu after
-- a description and put its id on «✅ Terminar» after logging sets. null when the chat is not linked, nothing is
-- pending, it expired, the action is 'create' (no habit yet) or the habit is gone or not the linked user's.
create or replace function public.telegram_pending_habit(p_secret text, p_chat_id bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_habit_id uuid;
begin
  perform private.telegram_check_secret(p_secret);

  select p.habit_id into v_habit_id
  from private.telegram_pending p
  join public.telegram_links l on l.chat_id = p.chat_id
  join public.habits h on h.id = p.habit_id and h.user_id = l.user_id
  where p.chat_id = p_chat_id
    and p.action in ('rename', 'describe', 'sets')
    and p.expires_at > pg_catalog.now();

  return v_habit_id;
end;
$$;

revoke all on function public.telegram_pending_habit(text, bigint) from public, anon, authenticated;
grant execute on function public.telegram_pending_habit(text, bigint) to anon;
