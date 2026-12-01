-- Kitchen stock: what each household has at home, by batch, with use-by dates.
create table public.kitchen_stock (
  id text primary key check (char_length(id) between 1 and 160),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_name text not null check (char_length(item_name) between 1 and 120),
  category text not null default 'Other Essentials' check (char_length(category) <= 60),
  quantity double precision not null check (quantity >= 0 and quantity <= 100000),
  unit text not null check (char_length(unit) between 1 and 40),
  purchased_on date not null default current_date,
  expires_on date,
  low_stock_at double precision check (low_stock_at is null or low_stock_at >= 0),
  source text not null default 'manual' check (source in ('manual','market')),
  source_ref text check (source_ref is null or char_length(source_ref) <= 300),
  notes text not null default '' check (char_length(notes) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kitchen_stock_user_idx on public.kitchen_stock (user_id, item_name);
create unique index kitchen_stock_source_ref_idx on public.kitchen_stock (user_id, source_ref) where source_ref is not null;

create trigger kitchen_stock_updated_at before update on public.kitchen_stock
  for each row execute function public.set_updated_at();
create trigger kitchen_stock_lock_owner before update on public.kitchen_stock
  for each row execute function public.lock_owner_columns();

alter table public.kitchen_stock enable row level security;
create policy "kitchen_stock: read own" on public.kitchen_stock for select to authenticated
  using (user_id = (select auth.uid()));
create policy "kitchen_stock: add own" on public.kitchen_stock for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "kitchen_stock: update own" on public.kitchen_stock for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "kitchen_stock: delete own" on public.kitchen_stock for delete to authenticated
  using (user_id = (select auth.uid()));

-- Cooking a meal uses up stock; what it took is kept so "not cooked" can put it back.
alter table public.meals
  add column cooked_at timestamptz,
  add column stock_deductions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(stock_deductions) = 'array' and jsonb_array_length(stock_deductions) <= 100);
