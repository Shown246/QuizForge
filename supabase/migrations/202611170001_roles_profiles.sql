-- Migration owner remains postgres. RPC owners are not table owners or role members.
create role quizforge_learner nologin noinherit nobypassrls;
create role quizforge_operator nologin noinherit nobypassrls;
grant quizforge_learner, quizforge_operator to postgres;
create schema app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to quizforge_learner, quizforge_operator;
grant create on schema app_private, public to quizforge_learner;
grant usage on schema public, auth, extensions to quizforge_learner, quizforge_operator;
grant execute on function auth.uid() to quizforge_learner;
alter default privileges in schema app_private revoke all on tables from public, anon, authenticated;
alter default privileges in schema app_private revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
create table app_private.profiles (
 user_id uuid primary key references auth.users(id) on delete restrict,
 status text not null default 'active' check(status in ('active','deleting')),
 registered_at timestamptz not null, verified_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table app_private.profiles enable row level security;
alter table app_private.profiles force row level security;
grant select on app_private.profiles to quizforge_learner;
create policy own_profile on app_private.profiles for select to quizforge_learner
 using(user_id=(select auth.uid()) and status='active' and verified_at is not null);
create function app_private.sync_auth_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into app_private.profiles(user_id,registered_at,verified_at)
 values(new.id,new.created_at,new.email_confirmed_at)
 on conflict(user_id) do update set registered_at=excluded.registered_at,verified_at=excluded.verified_at,updated_at=now();
 return new;
end $$;
create trigger quizforge_auth_sync after insert or update of email_confirmed_at on auth.users
 for each row execute function app_private.sync_auth_profile();
insert into app_private.profiles(user_id,registered_at,verified_at)
 select id,created_at,email_confirmed_at from auth.users on conflict(user_id) do nothing;
create function app_private.account_gate() returns uuid language plpgsql set search_path='' as $$
declare caller uuid:=auth.uid();
begin
 if caller is null then raise exception using errcode='PT401',message='UNAUTHENTICATED'; end if;
 perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('account:'||caller::text,0));
 if not exists(select 1 from app_private.profiles where user_id=caller) then raise exception using errcode='PT403',message='ACCOUNT_UNAVAILABLE'; end if;
 return caller;
end $$;
alter function app_private.account_gate() owner to quizforge_learner;
create function public.quizforge_account() returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid;
begin caller:=app_private.account_gate();return jsonb_build_object('id',caller);end $$;
alter function public.quizforge_account() owner to quizforge_learner;
revoke all on function public.quizforge_account() from public,anon,authenticated;
grant execute on function public.quizforge_account() to authenticated;
-- Operational deletion obtains this gate before touching profile/content rows.
create function app_private.lock_account_deletion(subject uuid) returns void language sql set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('account:'||subject::text,0));
$$;
revoke all on function app_private.lock_account_deletion(uuid) from public,anon,authenticated,quizforge_learner;
grant execute on function app_private.lock_account_deletion(uuid) to quizforge_operator;
