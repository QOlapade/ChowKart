-- Customer support messages from the Contact page. Anyone can send one;
-- people read only their own, and admins read and resolve all of them.

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254 and email like '%_@_%'),
  topic text not null check (topic in ('order', 'account', 'vendor', 'other')),
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

create index support_requests_created_idx on public.support_requests (created_at desc);

alter table public.support_requests enable row level security;
revoke all on table public.support_requests from public, anon, authenticated;
grant insert on table public.support_requests to anon, authenticated;
grant select on table public.support_requests to authenticated;
grant update (status) on table public.support_requests to authenticated;

create policy "support: anyone can send" on public.support_requests for insert to anon, authenticated
  with check (status = 'open' and (user_id is null or user_id = (select auth.uid())));
create policy "support: read own or admin" on public.support_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "support: admin resolve" on public.support_requests for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Support contact buttons (email, WhatsApp) shown on the Contact page.
-- Admins edit the value and switch each on or off; the public sees only switched-on rows.

create table public.support_contacts (
  channel text primary key check (channel in ('email', 'whatsapp')),
  value text not null default '' check (
    char_length(value) <= 254
    and (channel <> 'email' or value = '' or value like '%_@_%')
    and (channel <> 'whatsapp' or value ~ '^[1-9][0-9]{7,14}$' or value = '')
  ),
  enabled boolean not null default false check (not enabled or value <> '')
);

insert into public.support_contacts (channel) values ('email'), ('whatsapp');

alter table public.support_contacts enable row level security;
revoke all on table public.support_contacts from public, anon, authenticated;
grant select on table public.support_contacts to anon, authenticated;
grant update (value, enabled) on table public.support_contacts to authenticated;

create policy "support contacts: anon read switched on" on public.support_contacts for select to anon
  using (enabled);
create policy "support contacts: read switched on or admin" on public.support_contacts for select to authenticated
  using (enabled or (select public.is_admin()));
create policy "support contacts: admin edit" on public.support_contacts for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
