-- These helpers are not a client API. Triggers still call the vendor functions;
-- Postgres does not re-check EXECUTE when a trigger fires.
revoke execute on function public.consume_chowie_rate_limit(text, int, int, int, int) from public, anon, authenticated;
revoke execute on function public.guard_verified_vendors_limit() from public, anon, authenticated;
revoke execute on function public.sync_market_verified_vendors_count() from public, anon, authenticated;
