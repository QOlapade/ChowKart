-- FR-16: Team price approval workflow on market_prices (pending/approved/rejected)
-- FR-20: Dedicated vendors table with up to 5 verified vendors per market and auto-synced counts

-- ── FR-16: Approval status on market_prices ────────────────────────────────

alter table public.market_prices
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected')),
  add column if not exists submitted_by uuid references auth.users (id) on delete set null,
  add column if not exists approved_by uuid references auth.users (id) on delete set null,
  add column if not exists approved_at timestamptz;

create index if not exists market_prices_approval_idx
  on public.market_prices (approval_status, market_id);

-- Only approved prices are visible to shoppers; admins can view pending/rejected rows for review.
-- Separate anon vs authenticated policies because anon cannot execute public.is_admin().
drop policy if exists "prices: public read" on public.market_prices;
create policy "prices: anon read approved" on public.market_prices
  for select to anon
  using (approval_status = 'approved');
create policy "prices: authenticated read approved or admin" on public.market_prices
  for select to authenticated
  using (approval_status = 'approved' or (select public.is_admin()));

-- ── FR-20: Dedicated vendors table (up to 5 verified vendors per market) ───

create table if not exists public.vendors (
  id text primary key default gen_random_uuid()::text check (char_length(id) between 1 and 120),
  market_id text not null references public.markets (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  stall_location text not null default '' check (char_length(stall_location) <= 160),
  specialty text not null default '' check (char_length(specialty) <= 120),
  phone text check (phone is null or char_length(phone) <= 30),
  is_verified boolean not null default true,
  verified_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists vendors_market_idx on public.vendors (market_id);

create trigger vendors_updated_at
  before update on public.vendors
  for each row execute function public.set_updated_at();

-- Enforce at most 5 verified vendors per market (SRS FR-20).
create or replace function public.guard_verified_vendors_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  verified_cnt int;
begin
  if new.is_verified then
    select count(*) into verified_cnt
    from public.vendors v
    where v.market_id = new.market_id
      and v.is_verified = true
      and v.id is distinct from new.id;

    if verified_cnt >= 5 then
      raise exception 'A market can have at most 5 verified vendors (FR-20)';
    end if;

    if tg_op = 'INSERT' or old.is_verified is distinct from true then
      new.verified_at := coalesce(new.verified_at, now());
      new.verified_by := coalesce(new.verified_by, (select auth.uid()));
    end if;
  else
    new.verified_at := null;
    new.verified_by := null;
  end if;
  return new;
end $$;

create trigger vendors_guard_limit
  before insert or update on public.vendors
  for each row execute function public.guard_verified_vendors_limit();

-- Keep markets.verified_vendors_count and markets.is_verified in sync with public.vendors.
create or replace function public.sync_market_verified_vendors_count()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target_id text;
  cnt int;
begin
  if tg_op = 'DELETE' then
    target_id := old.market_id;
  else
    target_id := new.market_id;
  end if;

  select count(*) into cnt
  from public.vendors v
  where v.market_id = target_id and v.is_verified = true;

  update public.markets m
  set verified_vendors_count = cnt,
      is_verified = (cnt > 0 or m.partner_status = 'Partnered')
  where m.id = target_id;

  if tg_op = 'UPDATE' and old.market_id is distinct from new.market_id then
    select count(*) into cnt
    from public.vendors v
    where v.market_id = old.market_id and v.is_verified = true;

    update public.markets m
    set verified_vendors_count = cnt,
        is_verified = (cnt > 0 or m.partner_status = 'Partnered')
    where m.id = old.market_id;
  end if;

  return coalesce(new, old);
end $$;

create trigger vendors_sync_market_count
  after insert or update or delete on public.vendors
  for each row execute function public.sync_market_verified_vendors_count();

alter table public.vendors enable row level security;

create policy "vendors: anon read verified" on public.vendors
  for select to anon
  using (is_verified = true);

create policy "vendors: authenticated read verified or admin" on public.vendors
  for select to authenticated
  using (is_verified = true or (select public.is_admin()));

create policy "vendors: admin insert" on public.vendors
  for insert to authenticated
  with check ((select public.is_admin()));

create policy "vendors: admin update" on public.vendors
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "vendors: admin delete" on public.vendors
  for delete to authenticated
  using ((select public.is_admin()));
