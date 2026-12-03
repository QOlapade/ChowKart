-- Shared database-backed rate limiting for the Chowie AI API.
-- Replaces per-instance in-memory counters so limits are enforced consistently
-- across multiple Vercel serverless instances and Express replicas.

create table public.chowie_rate_limits (
  bucket_key text primary key check (char_length(bucket_key) between 1 and 160),
  window_start timestamptz not null,
  request_count int not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now()
);

create index chowie_rate_limits_updated_idx on public.chowie_rate_limits (updated_at);

-- Lock down the table completely: clients can never read or write buckets directly.
alter table public.chowie_rate_limits enable row level security;
revoke all on table public.chowie_rate_limits from public, anon, authenticated;

-- Atomically checks and increments per-user, per-IP, and global daily quotas
-- inside a single Postgres transaction. Only increments if all three limits allow
-- the request, so rejected requests never burn shared quotas.
create or replace function public.consume_chowie_rate_limit(
  p_ip_key text,
  p_user_limit int default 20,
  p_ip_limit int default 40,
  p_daily_limit int default 2000,
  p_window_seconds int default 600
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
  v_uid uuid := (select auth.uid());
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

  -- Acquire transaction-scoped advisory locks in canonical order to prevent
  -- races and deadlocks across concurrent serverless invocations.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_daily_key, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_ip_bucket, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_bucket, 0));

  -- 1. Read user window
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

  -- 2. Read IP window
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

  -- 3. Read global daily window (UTC day)
  select rl.window_start, rl.request_count
    into v_rec
    from public.chowie_rate_limits rl
   where rl.bucket_key = v_daily_key;
  if found and v_rec.window_start >= v_daily_win_start then
    v_daily_count := v_rec.request_count;
  end if;

  -- Check all limits before incrementing anything.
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

  -- All three checks passed: increment atomically.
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

  -- Opportunistically prune stale user/IP buckets older than 24 hours.
  if v_daily_count % 200 = 0 then
    delete from public.chowie_rate_limits
     where bucket_key <> v_daily_key
       and updated_at < v_now - interval '24 hours';
  end if;

  return query select true, 'ok'::text, 0, v_user_count, v_ip_count, v_daily_count;
end $$;

revoke all on function public.consume_chowie_rate_limit(text, int, int, int, int) from public, anon;
grant execute on function public.consume_chowie_rate_limit(text, int, int, int, int) to authenticated;
