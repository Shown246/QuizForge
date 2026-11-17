-- Hosted Supabase may reserve auth schema grants to supabase_auth_admin.
-- Read the same PostgREST verified claim context without changing Auth grants.
create function app_private.caller_id() returns uuid language sql stable set search_path='' as $$
 select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid;
$$;
grant execute on function app_private.caller_id() to quizforge_learner;
do $$declare fn record;pol record;begin
 for fn in select pg_get_functiondef(p.oid) as definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app_private' and p.prokind='f' and p.prosrc like '%auth.uid()%' loop
  execute replace(fn.definition,'auth.uid()','app_private.caller_id()');
 end loop;
 for pol in select * from pg_policies where schemaname='app_private' loop
  execute format('alter policy %I on app_private.%I %s %s',pol.policyname,pol.tablename,
   case when pol.qual is not null then 'using ('||replace(pol.qual,'auth.uid()','app_private.caller_id()')||')' else '' end,
   case when pol.with_check is not null then 'with check ('||replace(pol.with_check,'auth.uid()','app_private.caller_id()')||')' else '' end);
 end loop;
end $$;
