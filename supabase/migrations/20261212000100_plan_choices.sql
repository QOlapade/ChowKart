-- Keep the choices a plan was built with, so rebuilding it (from Meals or Chowie) keeps them:
-- the budget strategy, the cooking rhythm and which meals are cooked each day.
-- Plans saved before this keep the old behaviour: balanced, any pace, three meals a day.
alter table public.plans
  add column if not exists focus_mode text not null default 'balanced'
    check (focus_mode in ('balanced','stretch_budget','high_protein','quick_student')),
  add column if not exists cooking_style text not null default 'all'
    check (cooking_style in ('all','quick','batch')),
  add column if not exists meal_periods text[] not null default '{Breakfast,Lunch,Dinner}'
    check (cardinality(meal_periods) between 1 and 3 and meal_periods <@ array['Breakfast','Lunch','Dinner']);
