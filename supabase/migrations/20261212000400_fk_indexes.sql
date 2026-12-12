-- Cover foreign keys flagged by the Supabase performance advisor, so lookups and
-- deletes of the referenced users don't scan these tables.
create index if not exists market_prices_approved_by_idx on public.market_prices (approved_by);
create index if not exists market_prices_submitted_by_idx on public.market_prices (submitted_by);
create index if not exists support_requests_user_id_idx on public.support_requests (user_id);
create index if not exists vendors_verified_by_idx on public.vendors (verified_by);
