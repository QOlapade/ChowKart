-- The live food & recipe catalogue (SRS NFR-14: admins manage foods and recipes).
--   status 'approved'  → everyone sees it (the Nigerian starter set, admin additions, published user additions)
--   status 'private'   → only the person who added it (used in their own plans)
--   status 'submitted' → the owner asked an admin to publish it
--   status 'rejected'  → an admin decided not to publish it (the owner still sees it, with the admin's note)
-- owner_id is null for items that came from ChowKart itself.

create table public.catalog_foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete set null default auth.uid(),
  status text not null default 'private' check (status in ('private', 'submitted', 'approved', 'rejected')),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  local_aliases text[] not null default '{}' check (cardinality(local_aliases) <= 20),
  category text not null check (category in ('Grains & Staples', 'Vegetables', 'Proteins', 'Fruits', 'Oils & Seasonings', 'Other Essentials')),
  default_unit text not null check (char_length(default_unit) between 1 and 24),
  supported_units text[] not null default '{}' check (cardinality(supported_units) <= 12),
  unit_multipliers jsonb not null default '{}' check (jsonb_typeof(unit_multipliers) = 'object'),
  allergen_tags text[] not null default '{}',
  dietary_exclusion text[] not null default '{}' check (dietary_exclusion <@ array['vegetarian', 'vegan', 'pescatarian', 'halal']),
  food_groups text[] not null default '{}' check (food_groups <@ array['energy', 'protein', 'vegetables', 'fruit', 'fats']),
  shelf_life_days integer not null default 7 check (shelf_life_days between 0 and 3650),
  price_min integer check (price_min between 0 and 10000000),
  price_max integer check (price_max between 0 and 10000000),
  notes text check (char_length(notes) <= 500),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (price_min is null or price_max is null or price_max >= price_min)
);

create table public.catalog_recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete set null default auth.uid(),
  status text not null default 'private' check (status in ('private', 'submitted', 'approved', 'rejected')),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  periods text[] not null check (cardinality(periods) between 1 and 3 and periods <@ array['Breakfast', 'Lunch', 'Dinner']),
  base_servings integer not null default 1 check (base_servings between 1 and 50),
  ingredients jsonb not null check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) between 1 and 40),
  cooking_steps text[] not null default '{}' check (cardinality(cooking_steps) <= 30),
  diet_tags text[] not null default '{none}',
  allergen_tags text[] not null default '{}',
  dislike_tags text[] not null default '{}',
  budget_tier text not null default 'budget' check (budget_tier in ('budget', 'moderate', 'rich')),
  prep_minutes integer check (prep_minutes between 1 and 1440),
  batch_friendly boolean not null default false,
  region text check (char_length(region) <= 40),
  notes text check (char_length(notes) <= 500),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One published item per name; a person can't have two of their own with the same name.
create unique index catalog_foods_published_name on public.catalog_foods (lower(btrim(name))) where status = 'approved';
create unique index catalog_foods_owner_name on public.catalog_foods (owner_id, lower(btrim(name))) where status <> 'approved' and owner_id is not null;
create unique index catalog_recipes_published_name on public.catalog_recipes (lower(btrim(name))) where status = 'approved';
create unique index catalog_recipes_owner_name on public.catalog_recipes (owner_id, lower(btrim(name))) where status <> 'approved' and owner_id is not null;
create index catalog_foods_owner on public.catalog_foods (owner_id);
create index catalog_recipes_owner on public.catalog_recipes (owner_id);
create index catalog_foods_status on public.catalog_foods (status);
create index catalog_recipes_status on public.catalog_recipes (status);
create index catalog_foods_reviewed_by on public.catalog_foods (reviewed_by);
create index catalog_recipes_reviewed_by on public.catalog_recipes (reviewed_by);

create trigger catalog_foods_updated_at before update on public.catalog_foods
  for each row execute function public.set_updated_at();
create trigger catalog_recipes_updated_at before update on public.catalog_recipes
  for each row execute function public.set_updated_at();

-- Only admins publish or reject. Ordinary users can add and change their own
-- items as 'private' or 'submitted', can't change who owns them, can't touch
-- review fields, and can't change an item once it is published.
create or replace function public.guard_catalog_row()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  -- Migrations and the service role (no signed-in user) are trusted.
  if (select auth.uid()) is null then
    return new;
  end if;
  if (select public.is_admin()) then
    -- What admins add belongs to ChowKart, not to them personally.
    if tg_op = 'INSERT' then
      new.owner_id := null;
    end if;
    if tg_op = 'INSERT' or new.status is distinct from old.status then
      if new.status in ('approved', 'rejected') then
        new.reviewed_by := (select auth.uid());
        new.reviewed_at := now();
      end if;
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.owner_id := (select auth.uid());
    new.review_note := null;
  else
    if old.status = 'approved' then
      raise exception 'Published items can only be changed by an admin' using errcode = '42501';
    end if;
    new.owner_id := old.owner_id;
    new.review_note := old.review_note;
  end if;
  if new.status not in ('private', 'submitted') then
    raise exception 'Only an admin can publish or reject' using errcode = '42501';
  end if;
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end $$;

create trigger catalog_foods_guard before insert or update on public.catalog_foods
  for each row execute function public.guard_catalog_row();
create trigger catalog_recipes_guard before insert or update on public.catalog_recipes
  for each row execute function public.guard_catalog_row();
revoke all on function public.guard_catalog_row() from public, anon, authenticated;

alter table public.catalog_foods enable row level security;
alter table public.catalog_recipes enable row level security;

do $$
declare t text;
begin
  foreach t in array array['catalog_foods', 'catalog_recipes'] loop
    execute format('create policy "%1$s: guests read published" on public.%1$I for select to anon using (status = ''approved'')', t);
    execute format('create policy "%1$s: read published, own, or as admin" on public.%1$I for select to authenticated using (status = ''approved'' or owner_id = (select auth.uid()) or (select public.is_admin()))', t);
    execute format('create policy "%1$s: add own" on public.%1$I for insert to authenticated with check (owner_id = (select auth.uid()) or (select public.is_admin()))', t);
    execute format('create policy "%1$s: change own unpublished, or as admin" on public.%1$I for update to authenticated using ((owner_id = (select auth.uid()) and status <> ''approved'') or (select public.is_admin())) with check (owner_id = (select auth.uid()) or (select public.is_admin()))', t);
    execute format('create policy "%1$s: delete own unpublished, or as admin" on public.%1$I for delete to authenticated using ((owner_id = (select auth.uid()) and status <> ''approved'') or (select public.is_admin()))', t);
  end loop;
end $$;

grant select on public.catalog_foods, public.catalog_recipes to anon;
grant select, insert, update, delete on public.catalog_foods, public.catalog_recipes to authenticated;

-- Admins see who added what (name and email only).
create or replace view public.catalog_authors with (security_invoker = true) as
  select id, full_name, email from public.profiles;
grant select on public.catalog_authors to authenticated;
