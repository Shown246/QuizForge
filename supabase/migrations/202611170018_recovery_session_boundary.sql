-- Recovery state belongs to a session, never the whole account. It survives
-- cookie removal/refresh and cannot be cleared by a learner RPC.
create table app_private.recovery_sessions (
 session_id uuid primary key, owner_id uuid not null references app_private.profiles(user_id), created_at timestamptz not null default now()
);
alter table app_private.recovery_sessions enable row level security;
alter table app_private.recovery_sessions force row level security;
grant select,insert on app_private.recovery_sessions to quizforge_learner;
grant select,delete on app_private.recovery_sessions to quizforge_operator;
create policy own_recovery on app_private.recovery_sessions to quizforge_learner using(owner_id=app_private.caller_id()) with check(owner_id=app_private.caller_id());
create policy operator_only on app_private.recovery_sessions to quizforge_operator using(true);
grant create on schema public,app_private to quizforge_learner;
create function public.quizforge_mark_recovery() returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid:=app_private.active_account_gate(); session uuid:=(current_setting('request.jwt.claims',true)::jsonb->>'session_id')::uuid;
begin
 if session is null then raise exception using errcode='PT401',message='UNAUTHENTICATED';end if;
 insert into app_private.recovery_sessions(session_id,owner_id) values(session,caller) on conflict do nothing;
 return '{}'::jsonb;
end $$;
alter function public.quizforge_mark_recovery() owner to quizforge_learner;
revoke all on function public.quizforge_mark_recovery() from public,anon,authenticated,service_role;
grant execute on function public.quizforge_mark_recovery() to authenticated;
create or replace function app_private.account_gate() returns uuid language plpgsql set search_path='' as $$
declare caller uuid:=app_private.active_account_gate(); claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
begin
 if exists(select 1 from app_private.recovery_sessions where session_id=(claims->>'session_id')::uuid and owner_id=caller) then raise exception using errcode='PT403',message='RECOVERY_REQUIRED';end if;
 return caller;
end $$;
revoke create on schema public,app_private from quizforge_learner;
