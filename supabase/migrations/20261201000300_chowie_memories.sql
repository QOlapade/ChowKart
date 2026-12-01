-- Chowie's long-term memory: lasting facts a user told Chowie (e.g. "Son dislikes okra").
-- Users can see and delete every memory in Profile → What Chowie remembers.
create table public.chowie_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fact text not null check (char_length(fact) between 3 and 300),
  category text not null default 'other'
    check (category in ('household','preferences','health_diet','budget','shopping','other')),
  thread_id text check (thread_id is null or char_length(thread_id) <= 160),
  created_at timestamptz not null default now()
);
create index chowie_memories_user_idx on public.chowie_memories (user_id, created_at);

alter table public.chowie_memories enable row level security;
create policy "chowie_memories: read own" on public.chowie_memories for select to authenticated
  using (user_id = (select auth.uid()));
create policy "chowie_memories: add own" on public.chowie_memories for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "chowie_memories: delete own" on public.chowie_memories for delete to authenticated
  using (user_id = (select auth.uid()));

-- At most 100 memories per person.
create or replace function public.limit_chowie_memories()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.chowie_memories where user_id = new.user_id) >= 100 then
    raise exception 'memory limit reached (100). Delete some in Profile first.';
  end if;
  return new;
end $$;
revoke execute on function public.limit_chowie_memories() from public, anon, authenticated;
create trigger chowie_memories_limit before insert on public.chowie_memories
  for each row execute function public.limit_chowie_memories();
