-- How the person usually cooks, asked in onboarding (plan item 22): 'all' (gas or a full
-- kitchen), 'quick' (hotplate or quick meals) or 'batch' (cook once, eat twice).
-- New plans start from it; each plan can still change it.
alter table public.profiles add column if not exists default_cooking_style text not null default 'all'
  check (default_cooking_style in ('all', 'quick', 'batch'));
