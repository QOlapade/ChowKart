-- Fix #11: keep admin private/submitted drafts owned by the admin instead of
-- setting owner_id := null (which orphaned them from MyFoodsPage, usableFor(),
-- and AdminCatalogPage). Direct admin publications (status = 'approved') still
-- belong to ChowKart (owner_id := null).
create or replace function public.guard_catalog_row()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  -- Migrations and the service role (no signed-in user) are trusted.
  if (select auth.uid()) is null then
    return new;
  end if;
  if (select public.is_admin()) then
    -- Published items added directly by an admin belong to ChowKart;
    -- unpublished drafts stay owned by the admin so they are never orphaned.
    if tg_op = 'INSERT' then
      if new.status = 'approved' then
        new.owner_id := null;
      else
        new.owner_id := (select auth.uid());
      end if;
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

revoke all on function public.guard_catalog_row() from public, anon, authenticated;
