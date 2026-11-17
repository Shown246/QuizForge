grant create on schema app_private to quizforge_learner;
alter function app_private.account_gate() rename to active_account_gate;
create function app_private.account_gate() returns uuid language plpgsql set search_path='' as $$
declare claims jsonb:=coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
begin
 if exists(select 1 from jsonb_array_elements(coalesce(claims->'amr','[]'::jsonb)) method where method->>'method'='recovery') then
  raise exception using errcode='PT403',message='RECOVERY_REQUIRED';
 end if;
 return app_private.active_account_gate();
end $$;
alter function app_private.account_gate() owner to quizforge_learner;
revoke all on function app_private.account_gate() from public,anon,authenticated,service_role;
grant execute on function app_private.account_gate() to quizforge_learner;
revoke create on schema app_private from quizforge_learner;
