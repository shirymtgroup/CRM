-- Supabase adds public.rls_auto_enable() to new projects (it switches row level security on for new tables).
-- It runs with the owner's rights and was callable through the API by anyone. Nobody needs to call it directly.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
