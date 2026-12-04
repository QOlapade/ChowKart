-- Clients must not call these helpers. The Chowie server calls the rate-limit
-- function with the service role and the verified user id. Vendor triggers
-- still fire: Postgres does not re-check EXECUTE when a trigger runs.
drop function if exists public.consume_chowie_rate_limit(text, int, int, int, int);

create function public.consume_chowie_rate_limit(
  p_user_id uuid,
  p_ip_key text,
  p_user_limit int,
  p_ip_limit int,
  p_daily_limit int,
  p_window_seconds int
)
returns table (
  allowed boolean,
  reason text,
  retry_after_seconds int,
  user_count int,
  ip_count int,
  daily_count int
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := p_user_id;
  v_now timestamptz := now();
  v_window_sec int := least(greatest(coalesce(p_window_seconds, 600), 60), 86400);
  v_user_limit int := least(greatest(coalesce(p_user_limit, 20), 1), 100);
  v_ip_limit int := least(greatest(coalesce(p_ip_limit, 40), 1), 300);
  v_daily_limit int := least(greatest(coalesce(p_daily_limit, 2000), 1), 50000);
  v_ip_clean text := btrim(coalesce(p_ip_key, ''));
  v_daily_key text := 'global:daily';
  v_ip_bucket text;
  v_user_bucket text;
  v_daily_win_start timestamptz := (date_trunc('day', v_now at time zone 'utc') at time zone 'utc');
  v_rec record;
  v_user_count int := 0;
  v_user_win timestamptz := v_now;
  v_user_retry int := 0;
  v_ip_count int := 0;
  v_ip_win timestamptz := v_now;
  v_ip_retry int := 0;
  v_daily_count int := 0;
  v_daily_retry int := greatest(1, ceil(extract(epoch from ((v_daily_win_start + interval '1 day') - v_now)))::int);
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if char_length(v_ip_clean) < 1 or char_length(v_ip_clean) > 128 then
    raise exception 'Invalid IP bucket key' using errcode = '22023';
  end if;

  v_ip_bucket := 'ip:' || v_ip_clean;
  v_user_bucket := 'uid:' || v_uid::text;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_daily_key, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_ip_bucket, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_bucket, 0));

  select rl.window_start, rl.request_count
    into v_rec
    from public.chowie_rate_limits rl
   where rl.bucket_key = v_user_bucket;
  if found and (v_rec.window_start + make_interval(secs => v_window_sec)) > v_now then
    v_user_count := v_rec.request_count;
    v_user_win := v_rec.window_start;
    v_user_retry := greatest(
      1,
      ceil(extract(epoch from ((v_rec.window_start + make_interval(secs => v_window_sec)) - v_now)))::int
    );
  end if;

  select rl.window_start, rl.request_count
    into v_rec
    from public.chowie_rate_limits rl
   where rl.bucket_key = v_ip_bucket;
  if found and (v_rec.window_start + make_interval(secs => v_window_sec)) > v_now then
    v_ip_count := v_rec.request_count;
    v_ip_win := v_rec.window_start;
    v_ip_retry := greatest(
      1,
      ceil(extract(epoch from ((v_rec.window_start + make_interval(secs => v_window_sec)) - v_now)))::int
    );
  end if;

  select rl.window_start, rl.request_count
    into v_rec
    from public.chowie_rate_limits rl
   where rl.bucket_key = v_daily_key;
  if found and v_rec.window_start >= v_daily_win_start then
    v_daily_count := v_rec.request_count;
  end if;

  if v_user_count >= v_user_limit then
    return query select false, 'user_limit'::text, v_user_retry, v_user_count, v_ip_count, v_daily_count;
    return;
  end if;

  if v_ip_count >= v_ip_limit then
    return query select false, 'ip_limit'::text, v_ip_retry, v_user_count, v_ip_count, v_daily_count;
    return;
  end if;

  if v_daily_count >= v_daily_limit then
    return query select false, 'daily_limit'::text, v_daily_retry, v_user_count, v_ip_count, v_daily_count;
    return;
  end if;

  v_user_count := v_user_count + 1;
  v_ip_count := v_ip_count + 1;
  v_daily_count := v_daily_count + 1;

  insert into public.chowie_rate_limits (bucket_key, window_start, request_count, updated_at)
  values
    (v_user_bucket, v_user_win, v_user_count, v_now),
    (v_ip_bucket, v_ip_win, v_ip_count, v_now),
    (v_daily_key, v_daily_win_start, v_daily_count, v_now)
  on conflict (bucket_key) do update
    set window_start = excluded.window_start,
        request_count = excluded.request_count,
        updated_at = excluded.updated_at;

  if v_daily_count % 200 = 0 then
    delete from public.chowie_rate_limits
     where bucket_key <> v_daily_key
       and updated_at < v_now - interval '24 hours';
  end if;

  return query select true, 'ok'::text, 0, v_user_count, v_ip_count, v_daily_count;
end $$;

revoke all on function public.consume_chowie_rate_limit(uuid, text, int, int, int, int) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    grant execute on function public.consume_chowie_rate_limit(uuid, text, int, int, int, int) to service_role;
  end if;
end $$;

revoke execute on function public.guard_verified_vendors_limit() from public, anon, authenticated;
revoke execute on function public.sync_market_verified_vendors_count() from public, anon, authenticated;
