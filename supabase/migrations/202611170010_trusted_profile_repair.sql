-- Narrow trusted synchronization exception: no caller-supplied owner or metadata,
-- no returned Auth data, and no ability to reactivate a deleting account.
create function app_private.repair_own_profile() returns void language plpgsql security definer set search_path='' as $$
begin
 insert into app_private.profiles(user_id,registered_at,verified_at)
 select id,created_at,email_confirmed_at from auth.users where id=app_private.caller_id()
 on conflict(user_id) do update set registered_at=excluded.registered_at,verified_at=excluded.verified_at,updated_at=now();
end $$;
revoke all on function app_private.repair_own_profile() from public,anon,authenticated,service_role;
grant execute on function app_private.repair_own_profile() to quizforge_learner;
create or replace function app_private.account_gate() returns uuid language plpgsql set search_path='' as $$
declare caller uuid:=app_private.caller_id();
begin
 if caller is null then raise exception using errcode='PT401',message='UNAUTHENTICATED';end if;
 perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('account:'||caller::text,0));
 if not exists(select 1 from app_private.profiles where user_id=caller) then perform app_private.repair_own_profile();end if;
 if not exists(select 1 from app_private.profiles where user_id=caller) then raise exception using errcode='PT403',message='ACCOUNT_UNAVAILABLE';end if;
 return caller;
end $$;
