-- ChowKart schema (replaces Firestore). Access rules mirror the old
-- firestore.rules: users see and change only their own data, admins
-- manage shops and prices, anyone can read shops and prices, and price
-- reports always start as "pending".

create extension if not exists pgcrypto;

-- ── Helpers ────────────────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ── Profiles ───────────────────────────────────────────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text not null default '' check (char_length(email) <= 254),
  theme_preference text not null default 'chowkart-original' check (char_length(theme_preference) <= 40),
  custom_theme_color text check (custom_theme_color is null or custom_theme_color ~ '^#[0-9A-Fa-f]{6}$'),
  location_state text not null default 'Lagos' check (char_length(location_state) <= 80),
  location_city text not null default 'Lagos' check (char_length(location_city) <= 80),
  location_area text not null default 'Ikeja / Ojodu / Berger' check (char_length(location_area) <= 160),
  preferred_market_id text not null default 'mkt_mile12_lagos' check (char_length(preferred_market_id) <= 120),
  preferred_market_name text not null default 'Mile 12 International Market' check (char_length(preferred_market_name) <= 160),
  household_adults int not null default 1 check (household_adults between 0 and 50),
  household_children int not null default 0 check (household_children between 0 and 50),
  default_budget_ngn double precision not null default 18000 check (default_budget_ngn between 0 and 100000000),
  default_duration_days int not null default 7 check (default_duration_days between 1 and 31),
  pantry_items text[] not null default '{"Seasoning Cubes & Salt Pack"}' check (cardinality(pantry_items) <= 200),
  allergies text[] not null default '{}' check (cardinality(allergies) <= 50),
  dislikes text[] not null default '{}' check (cardinality(dislikes) <= 50),
  diet_type text not null default 'none' check (diet_type in ('none','vegetarian','vegan','pescatarian','halal')),
  food_notes text not null default '' check (char_length(food_notes) <= 2000),
  onboarding_completed boolean not null default false,
  deletion_requested boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create a profile row for every new sign-up (email, Google or phone).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  theme text := coalesce(nullif(meta->>'theme_preference', ''), 'chowkart-original');
  colour text := meta->>'custom_theme_color';
begin
  insert into public.profiles (id, email, full_name, theme_preference, custom_theme_color)
  values (
    new.id,
    left(coalesce(new.email, ''), 254),
    left(coalesce(nullif(meta->>'full_name', ''), nullif(meta->>'name', ''), split_part(coalesce(new.email, ''), '@', 1), 'ChowKart Shopper'), 120),
    left(theme, 40),
    case when theme = 'custom' and colour ~ '^#[0-9A-Fa-f]{6}$' then colour else null end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Shops and prices ───────────────────────────────────────────────────────

create table public.markets (
  id text primary key check (char_length(id) between 1 and 120),
  name text not null check (char_length(name) between 1 and 160),
  type text not null check (type in ('Open Market','Supermarket','Mini-Mart')),
  state text not null check (char_length(state) <= 80),
  city text not null default '' check (char_length(city) <= 80),
  area text not null default '' check (char_length(area) <= 160),
  address text check (address is null or char_length(address) <= 300),
  partner_status text check (partner_status is null or partner_status in ('Partnered','Pending','Baseline')),
  is_verified boolean not null default false,
  verified_vendors_count int not null default 0 check (verified_vendors_count between 0 and 100),
  last_updated date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index markets_state_idx on public.markets (state);

create table public.market_prices (
  id text primary key check (char_length(id) between 1 and 200),
  market_id text not null references public.markets (id) on delete cascade,
  market_name text not null check (char_length(market_name) <= 160),
  location_area text not null default '' check (char_length(location_area) <= 160),
  food_item_name text not null check (char_length(food_item_name) between 1 and 120),
  category text not null check (char_length(category) <= 60),
  unit text not null check (char_length(unit) between 1 and 40),
  price_min double precision not null check (price_min >= 0),
  price_max double precision not null check (price_max >= price_min),
  previous_price_avg double precision check (previous_price_avg is null or previous_price_avg >= 0),
  price_trend text not null default 'stable' check (price_trend in ('stable','increased','reduced')),
  verification_status text not null check (verification_status in ('Sample Price','Community Unverified','Verified Price','Partner Supermarket')),
  source_label text not null default '' check (char_length(source_label) <= 160),
  recorded_at date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index market_prices_market_idx on public.market_prices (market_id);

create table public.price_contributions (
  id text primary key default gen_random_uuid()::text check (char_length(id) between 1 and 120),
  submitted_by_uid uuid not null default auth.uid() references auth.users (id) on delete cascade,
  market_name text not null check (char_length(market_name) between 1 and 160),
  location_area text not null default '' check (char_length(location_area) <= 160),
  item_name text not null check (char_length(item_name) between 1 and 120),
  category text not null check (char_length(category) <= 60),
  unit text not null check (char_length(unit) between 1 and 40),
  price_min double precision not null check (price_min >= 0),
  price_max double precision not null check (price_max >= price_min and price_max <= 10000000),
  date_observed date not null,
  notes text check (notes is null or char_length(notes) <= 500),
  moderation_status text not null default 'pending' check (moderation_status in ('pending','approved','rejected','flagged')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index price_contributions_user_idx on public.price_contributions (submitted_by_uid);

-- ── Plans ──────────────────────────────────────────────────────────────────

create table public.plans (
  id text primary key check (char_length(id) between 1 and 120),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 160),
  total_budget double precision not null check (total_budget >= 0),
  duration_days int not null check (duration_days between 1 and 31),
  selected_days text[] not null default '{}' check (cardinality(selected_days) <= 31),
  household_adults int not null default 1 check (household_adults between 0 and 50),
  household_children int not null default 0 check (household_children between 0 and 50),
  location_area text not null default '' check (char_length(location_area) <= 200),
  market_id text not null default '' check (char_length(market_id) <= 120),
  market_name text not null default '' check (char_length(market_name) <= 160),
  diet_type text not null default 'none' check (diet_type in ('none','vegetarian','vegan','pescatarian','halal')),
  allergies text[] not null default '{}' check (cardinality(allergies) <= 50),
  dislikes text[] not null default '{}' check (cardinality(dislikes) <= 50),
  pantry_items text[] not null default '{}' check (cardinality(pantry_items) <= 200),
  status text not null default 'active' check (status in ('active','archived','completed')),
  estimated_min_total double precision not null default 0,
  estimated_max_total double precision not null default 0,
  actual_spent_total double precision not null default 0,
  item_count int not null default 0,
  purchased_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plans_user_idx on public.plans (user_id, created_at desc);

create table public.grocery_items (
  plan_id text not null references public.plans (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  category text not null check (char_length(category) <= 60),
  quantity double precision not null check (quantity >= 0),
  unit text not null check (char_length(unit) <= 40),
  unit_price_min double precision not null default 0,
  unit_price_max double precision not null default 0,
  line_total_min double precision not null default 0,
  line_total_max double precision not null default 0,
  price_source text not null default 'Sample Price' check (char_length(price_source) <= 40),
  price_updated_at text not null default '' check (char_length(price_updated_at) <= 40),
  is_purchased boolean not null default false,
  actual_paid double precision check (actual_paid is null or actual_paid >= 0),
  linked_meal_ids text[] not null default '{}' check (cardinality(linked_meal_ids) <= 200),
  is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (plan_id, id)
);
create index grocery_items_user_idx on public.grocery_items (user_id);

create table public.meals (
  plan_id text not null references public.plans (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day_index int not null check (day_index between 0 and 31),
  day_label text not null check (char_length(day_label) <= 20),
  period text not null check (period in ('Breakfast','Lunch','Dinner')),
  name text not null check (char_length(name) between 1 and 160),
  servings int not null check (servings between 1 and 50),
  ingredients text[] not null default '{}' check (cardinality(ingredients) <= 60),
  pantry_ingredients text[] not null default '{}' check (cardinality(pantry_ingredients) <= 60),
  needed_ingredients text[] not null default '{}' check (cardinality(needed_ingredients) <= 60),
  estimated_cost_min double precision not null default 0,
  estimated_cost_max double precision not null default 0,
  cooking_steps text[] not null default '{}' check (cardinality(cooking_steps) <= 40),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (plan_id, id)
);
create index meals_user_idx on public.meals (user_id);

-- ── Chowie chat history ───────────────────────────────────────────────────

create table public.chowie_threads (
  id text primary key check (char_length(id) between 1 and 120),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 160),
  plan_id text check (plan_id is null or char_length(plan_id) <= 120),
  message_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chowie_threads_user_idx on public.chowie_threads (user_id, updated_at desc);

create table public.chowie_messages (
  thread_id text not null references public.chowie_threads (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 120),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) <= 12000),
  action_status text not null default 'none' check (action_status in ('none','pending','applied','dismissed')),
  proposed_actions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (thread_id, id)
);
create index chowie_messages_user_idx on public.chowie_messages (user_id);

-- ── updated_at triggers ───────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['profiles','markets','market_prices','price_contributions','plans','grocery_items','meals','chowie_threads']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ── Row level security ─────────────────────────────────────────────────────

alter table public.admins enable row level security;
alter table public.profiles enable row level security;
alter table public.markets enable row level security;
alter table public.market_prices enable row level security;
alter table public.price_contributions enable row level security;
alter table public.plans enable row level security;
alter table public.grocery_items enable row level security;
alter table public.meals enable row level security;
alter table public.chowie_threads enable row level security;
alter table public.chowie_messages enable row level security;

-- admins: you can see whether you are one; nobody can change the list from the app.
create policy "admins: read own row" on public.admins for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- profiles: your own row only (admins can read all).
create policy "profiles: read own" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles: create own" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "profiles: delete own" on public.profiles for delete to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- markets and prices: everyone can read; only admins write.
create policy "markets: public read" on public.markets for select to anon, authenticated using (true);
create policy "markets: admin insert" on public.markets for insert to authenticated with check ((select public.is_admin()));
create policy "markets: admin update" on public.markets for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "markets: admin delete" on public.markets for delete to authenticated using ((select public.is_admin()));

create policy "prices: public read" on public.market_prices for select to anon, authenticated using (true);
create policy "prices: admin insert" on public.market_prices for insert to authenticated with check ((select public.is_admin()));
create policy "prices: admin update" on public.market_prices for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "prices: admin delete" on public.market_prices for delete to authenticated using ((select public.is_admin()));

-- price reports: users add their own as "pending" and see their own; admins moderate.
create policy "contributions: read own or admin" on public.price_contributions for select to authenticated
  using (submitted_by_uid = (select auth.uid()) or (select public.is_admin()));
create policy "contributions: add own pending" on public.price_contributions for insert to authenticated
  with check (submitted_by_uid = (select auth.uid()) and moderation_status = 'pending');
create policy "contributions: admin moderate" on public.price_contributions for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "contributions: admin delete" on public.price_contributions for delete to authenticated
  using ((select public.is_admin()));

-- plans, items, meals, chat: owner only (admins can read).
do $$
declare t text;
begin
  foreach t in array array['plans','grocery_items','meals','chowie_threads','chowie_messages']
  loop
    execute format('create policy "%1$s: read own" on public.%1$I for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()))', t);
    execute format('create policy "%1$s: add own" on public.%1$I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: update own" on public.%1$I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: delete own" on public.%1$I for delete to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()))', t);
  end loop;
end $$;

-- Child rows must belong to a plan or thread you own.
create policy "grocery_items: parent plan is yours" on public.grocery_items as restrictive for insert to authenticated
  with check (exists (select 1 from public.plans p where p.id = plan_id and p.user_id = (select auth.uid())));
create policy "meals: parent plan is yours" on public.meals as restrictive for insert to authenticated
  with check (exists (select 1 from public.plans p where p.id = plan_id and p.user_id = (select auth.uid())));
create policy "chowie_messages: parent thread is yours" on public.chowie_messages as restrictive for insert to authenticated
  with check (exists (select 1 from public.chowie_threads t where t.id = thread_id and t.user_id = (select auth.uid())));

-- Users can't change who owns a row or move it to another plan/thread.
create or replace function public.lock_owner_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['plans','grocery_items','meals','chowie_threads','chowie_messages']
  loop
    execute format('create trigger %I_lock_owner before update on public.%I for each row execute function public.lock_owner_columns()', t, t);
  end loop;
end $$;

create or replace function public.lock_parent_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'chowie_messages' then
    if new.thread_id is distinct from old.thread_id then raise exception 'thread_id cannot be changed'; end if;
  elsif new.plan_id is distinct from old.plan_id then
    raise exception 'plan_id cannot be changed';
  end if;
  return new;
end $$;
create trigger grocery_items_lock_parent before update on public.grocery_items for each row execute function public.lock_parent_columns();
create trigger meals_lock_parent before update on public.meals for each row execute function public.lock_parent_columns();
create trigger chowie_messages_lock_parent before update on public.chowie_messages for each row execute function public.lock_parent_columns();
