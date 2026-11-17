-- Content-free, bounded operator observations. No learner or direct API access.
create table app_private.operational_metrics (
 day date not null, action text not null check(action in ('quiz_save','attempt_submit','attempt_check')),
 outcome text not null check(outcome in ('ok','invalid','unauthorized','forbidden','not_found','conflict','unavailable','throttled')),
 count bigint not null default 1 check(count>0), primary key(day,action,outcome)
);
create table app_private.capacity_observations (
 metric text primary key check(metric in ('database_bytes','transfer_bytes','artifact_bytes','runner_minutes','mail_messages')),
 used numeric not null check(used>=0 and used<=9000000000000000),
 allowance numeric not null check(allowance>0 and allowance<=9000000000000000), measured_at timestamptz not null
);
alter table app_private.operational_metrics enable row level security;
alter table app_private.operational_metrics force row level security;
alter table app_private.capacity_observations enable row level security;
alter table app_private.capacity_observations force row level security;
revoke all on app_private.operational_metrics,app_private.capacity_observations from public,anon,authenticated,service_role;
grant select,insert,update,delete on app_private.operational_metrics,app_private.capacity_observations to quizforge_operator;
create policy operator_only on app_private.operational_metrics to quizforge_operator using(true) with check(true);
create policy operator_only on app_private.capacity_observations to quizforge_operator using(true) with check(true);

grant create on schema public to quizforge_operator;
create function public.quizforge_operations(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare op text:=input->>'operation'; moment timestamptz; result jsonb;
begin
 if input is null or jsonb_typeof(input)<>'object' or octet_length(input::text)>4096 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op='metric' then
  if input-array['operation','action','outcome']<>'{}'::jsonb or input->>'action' is null or input->>'outcome' is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  insert into app_private.operational_metrics(day,action,outcome) values((now() at time zone 'UTC')::date,input->>'action',input->>'outcome')
   on conflict(day,action,outcome) do update set count=app_private.operational_metrics.count+1;
  delete from app_private.operational_metrics where day<(now() at time zone 'UTC')::date-7;
  return '{}'::jsonb;
 elsif op='capacity' then
  if input-array['operation','metric','used','allowance','measuredAt']<>'{}'::jsonb or jsonb_typeof(input->'used') is distinct from 'number' or jsonb_typeof(input->'allowance') is distinct from 'number' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  moment:=(input->>'measuredAt')::timestamptz;
  if moment is null or not isfinite(moment) or moment>now()+interval '1 minute' or moment<now()-interval '24 hours' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  insert into app_private.capacity_observations(metric,used,allowance,measured_at) values(input->>'metric',(input->>'used')::numeric,(input->>'allowance')::numeric,moment)
   on conflict(metric) do update set used=excluded.used,allowance=excluded.allowance,measured_at=excluded.measured_at where excluded.measured_at>=app_private.capacity_observations.measured_at;
  return '{}'::jsonb;
 elsif op in ('backup-success','backup-failure') then
  if input-array['operation','snapshotAt','receiptDigest']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if op='backup-success' then
   moment:=(input->>'snapshotAt')::timestamptz;
   if moment is null or not isfinite(moment) or moment>now()+interval '1 minute' or moment<now()-interval '2 hours' or input->>'receiptDigest' is null or input->>'receiptDigest' !~ '^[0-9a-f]{64}$' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   insert into app_private.operational_status(name,last_success_at,receipt_digest) values('backup',moment,input->>'receiptDigest')
    on conflict(name) do update set last_success_at=greatest(app_private.operational_status.last_success_at,excluded.last_success_at),receipt_digest=case when app_private.operational_status.last_success_at is null or excluded.last_success_at>=app_private.operational_status.last_success_at then excluded.receipt_digest else app_private.operational_status.receipt_digest end,failure_count=0,updated_at=now();
  else
   insert into app_private.operational_status(name,last_failure_at,failure_count) values('backup',now(),1)
    on conflict(name) do update set last_failure_at=now(),failure_count=app_private.operational_status.failure_count+1,updated_at=now();
  end if;
  return '{}'::jsonb;
 elsif op='snapshot' then
  if input-array['operation']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  select jsonb_build_object(
   'observedAt',now(),'databaseBytes',pg_database_size(current_database()),
   'mail',(select jsonb_build_object('pending',count(*) filter(where state in ('pending','leased') and expires_at>now()),'oldestSeconds',extract(epoch from now()-min(created_at) filter(where state in ('pending','leased') and expires_at>now())),'retries',coalesce(sum(attempts) filter(where state in ('pending','leased')),0),'failed',count(*) filter(where state='failed'),'sends24h',(select count(*) from app_private.email_send_reservations where reserved_at>now()-interval '24 hours')) from app_private.email_outbox),
   'maintenance',(select jsonb_build_object('pending',count(*) filter(where state<>'complete'),'failed',count(*) filter(where state='failed'),'oldestSeconds',extract(epoch from now()-min(created_at) filter(where state<>'complete' and kind<>'retention'))) from app_private.maintenance_jobs),
   'heartbeats',coalesce((select jsonb_agg(jsonb_build_object('name',name,'lastSuccessAt',last_success_at,'failureCount',failure_count) order by name) from app_private.operational_status),'[]'::jsonb),
   'capacity',coalesce((select jsonb_agg(jsonb_build_object('metric',metric,'used',case when metric='database_bytes' then pg_database_size(current_database()) when metric='mail_messages' then (select count(*) from app_private.email_send_reservations where reserved_at>now()-interval '24 hours') else used end,'allowance',allowance,'measuredAt',case when metric in ('database_bytes','mail_messages') then now() else measured_at end) order by metric) from app_private.capacity_observations),'[]'::jsonb),
   'metrics',coalesce((select jsonb_agg(jsonb_build_object('action',action,'outcome',outcome,'count',count) order by action,outcome) from app_private.operational_metrics where day=(now() at time zone 'UTC')::date),'[]'::jsonb)
  ) into result;
  return result;
 end if;
 raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_operations(jsonb) owner to quizforge_operator;
revoke all on function public.quizforge_operations(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_operations(jsonb) to service_role;
revoke create on schema public from quizforge_operator;

-- Preserve the reviewed lifecycle/lock implementation; broaden only the receipt
-- grammar. A service credential remains required, and workers verify storage IO.
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_maintenance(jsonb)'::regprocedure) into body;
 if position('^local-v1:[0-9a-f]{64}$' in body)=0 then raise exception 'Unexpected maintenance receipt contract';end if;
 body:=replace(body,'^local-v1:[0-9a-f]{64}$','^(local-v1:[0-9a-f]{64}|github-v1:[0-9]{1,20}:[0-9a-f]{64})$');
 execute body;
end $migration$;
