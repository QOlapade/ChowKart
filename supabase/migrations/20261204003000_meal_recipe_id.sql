-- Which recipe each planned meal came from, so the grocery list still finds it after the dish is renamed.
alter table public.meals add column if not exists recipe_id text check (recipe_id is null or char_length(recipe_id) <= 160);
