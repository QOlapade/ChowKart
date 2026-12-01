-- The sign-up trigger runs on its own; nobody should call it through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- is_admin() is only needed by signed-in users' access rules (it only ever reveals your own admin status).
revoke execute on function public.is_admin() from anon;
