-- Controlled administrator management. Only an existing admin can grant or revoke access.
-- Self-promotion and self-demotion are blocked; the final administrator cannot be removed.
create or replace function public.admin_set_user_access(
  p_user_id uuid,
  p_make_admin boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_admin_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not (select public.is_admin()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'A user must be selected' using errcode = '22023';
  end if;
  if p_user_id = v_actor then
    raise exception 'You cannot change your own administrator access' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'User does not exist' using errcode = 'P0002';
  end if;

  -- Serialise role changes so concurrent requests cannot remove the final admin.
  lock table public.admins in exclusive mode;
  if p_make_admin then
    insert into public.admins (user_id) values (p_user_id) on conflict (user_id) do nothing;
  else
    select count(*) into v_admin_count from public.admins;
    if exists (select 1 from public.admins a where a.user_id = p_user_id) and v_admin_count <= 1 then
      raise exception 'At least one administrator must remain' using errcode = '42501';
    end if;
    delete from public.admins where user_id = p_user_id;
  end if;
end;
$$;

revoke all on function public.admin_set_user_access(uuid, boolean) from public, anon;
grant execute on function public.admin_set_user_access(uuid, boolean) to authenticated;
