grant create on schema public to quizforge_operator;
create function public.quizforge_mail_heartbeat(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if jsonb_typeof(input->'success') is distinct from 'boolean' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 insert into app_private.operational_status(name,last_success_at,last_failure_at,failure_count)
 values('email_worker',case when (input->>'success')::boolean then now() end,case when not (input->>'success')::boolean then now() end,case when (input->>'success')::boolean then 0 else 1 end)
 on conflict(name) do update set last_success_at=coalesce(excluded.last_success_at,app_private.operational_status.last_success_at),last_failure_at=coalesce(excluded.last_failure_at,app_private.operational_status.last_failure_at),failure_count=case when (input->>'success')::boolean then 0 else app_private.operational_status.failure_count+1 end,updated_at=now();
 return '{}'::jsonb;
end $$;
alter function public.quizforge_mail_heartbeat(jsonb) owner to quizforge_operator;
revoke all on function public.quizforge_mail_heartbeat(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_mail_heartbeat(jsonb) to service_role;
revoke create on schema public from quizforge_operator;
