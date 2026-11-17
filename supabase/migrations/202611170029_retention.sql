grant execute on function app_private.canonical(jsonb) to quizforge_operator;
-- Trusted guard only; no managed Auth session/user rows are exposed.
create function app_private.auth_absent(subject uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from auth.users where id=subject);
$$;
create function app_private.session_ended(subject uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from auth.sessions where id=subject);
$$;
revoke all on function app_private.auth_absent(uuid),app_private.session_ended(uuid) from public,anon,authenticated,service_role,quizforge_learner;
grant execute on function app_private.auth_absent(uuid),app_private.session_ended(uuid) to quizforge_operator;

grant create on schema app_private to quizforge_operator;
create function app_private.retention_slice() returns void language plpgsql set search_path='' as $$
declare ids uuid[];
begin
 -- Skip rows busy with a submit/check; their transactions remain authoritative.
 update app_private.attempts set status='expired' where id in(select id from app_private.attempts where status='in_progress' and expires_at<=now() order by expires_at,id for update skip locked limit 100);
 select array_agg(id) into ids from(select id from app_private.attempts where status<>'completed' and expires_at<=now()-interval '7 days' order by expires_at,id for update skip locked limit 100) a;
 delete from app_private.attempt_answers where attempt_id=any(ids);
 delete from app_private.attempts where id=any(ids);
 delete from app_private.request_deduplication where ctid in(select ctid from app_private.request_deduplication where expires_at<=now() order by expires_at for update skip locked limit 100);
 delete from app_private.rate_limit_buckets where ctid in(select ctid from app_private.rate_limit_buckets where expires_at<=now() order by expires_at for update skip locked limit 100);
 update app_private.email_outbox set state='expired',ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now()
  where id in(select id from app_private.email_outbox where state in ('pending','leased') and expires_at<=now() order by expires_at,id for update skip locked limit 100);
 delete from app_private.email_send_reservations where id in(select id from app_private.email_send_reservations where reserved_at<now()-interval '24 hours' order by reserved_at,id for update skip locked limit 100);
 delete from app_private.email_outbox where id in(select id from app_private.email_outbox where state not in ('pending','leased') and updated_at<now()-interval '7 days' order by updated_at,id for update skip locked limit 100);
 delete from app_private.activity_events where id in(select id from app_private.activity_events where occurred_at<now()-interval '90 days' order by occurred_at,id for update skip locked limit 100);
 delete from app_private.recovery_sessions where session_id in(select session_id from app_private.recovery_sessions where app_private.session_ended(session_id) order by created_at,session_id for update skip locked limit 100);
 -- Both ledger and safe job metadata live at least 14 days after completion.
 -- Pending/failed work is retained for retry and operator investigation.
 select array_agg(d.id) into ids from app_private.deletion_ledger d join app_private.maintenance_jobs j on j.deletion_id=d.id
  where j.state='complete' and greatest(d.deleted_at,j.updated_at)<now()-interval '14 days' and d.journal_confirmed_at is not null;
 if cardinality(ids)>100 then ids:=ids[1:100];end if;
 delete from app_private.maintenance_jobs where deletion_id=any(ids) and state='complete';
 delete from app_private.deletion_ledger where id=any(ids) and not exists(select 1 from app_private.maintenance_jobs where deletion_id=app_private.deletion_ledger.id);
end $$;
alter function app_private.retention_slice() owner to quizforge_operator;
revoke all on function app_private.retention_slice() from public,anon,authenticated,service_role,quizforge_learner;
grant execute on function app_private.retention_slice() to quizforge_operator;
revoke create on schema app_private from quizforge_operator;

-- Forward additions to the applied state machine. Account residual tables are
-- drained in bounded slices before deleting the profile; Auth is the last step.
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_maintenance(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$if op='claim' then$old$,$new$if op='claim' then
  insert into app_private.maintenance_jobs(kind,subject_id,next_attempt_at) values('retention','00000000-0000-0000-0000-000000000004',now()) on conflict(kind,subject_id) do nothing;$new$);
 body:=replace(body,$old$if op='fail' then$old$,$new$if op='retention' and job.kind='retention' then
  perform app_private.retention_slice();
  update app_private.maintenance_jobs set state='pending',step=0,lease_token=null,lease_until=null,next_attempt_at=now()+interval '15 minutes',last_error=null,updated_at=now() where id=job.id;
  return jsonb_build_object('state','pending','step',0);
 elsif op='fail' then$new$);
 body:=replace(body,$old$delete from app_private.collections where owner_id=person;
    delete from app_private.activity_events where owner_id=person;
    delete from app_private.request_deduplication where owner_id=person;
    delete from app_private.rate_limit_buckets where subject=person;
    delete from app_private.recovery_sessions where owner_id=person;
    delete from app_private.email_send_reservations where job_id in(select id from app_private.email_outbox where subject_id=person);
    delete from app_private.email_outbox where subject_id=person;
    delete from app_private.profiles where user_id=person;
    update app_private.maintenance_jobs set step=2 where id=job.id;$old$,
 $new$delete from app_private.collections where id in(select id from app_private.collections where owner_id=person order by id limit 100);
    delete from app_private.activity_events where id in(select id from app_private.activity_events where owner_id=person order by id limit 100);
    delete from app_private.request_deduplication where ctid in(select ctid from app_private.request_deduplication where owner_id=person limit 100);
    delete from app_private.rate_limit_buckets where ctid in(select ctid from app_private.rate_limit_buckets where subject=person limit 100);
    delete from app_private.recovery_sessions where session_id in(select session_id from app_private.recovery_sessions where owner_id=person limit 100);
    delete from app_private.email_send_reservations where id in(select r.id from app_private.email_send_reservations r join app_private.email_outbox o on o.id=r.job_id where o.subject_id=person limit 100);
    delete from app_private.email_outbox where id in(select id from app_private.email_outbox where subject_id=person and not exists(select 1 from app_private.email_send_reservations where job_id=email_outbox.id) order by id limit 100);
    if not exists(select 1 from app_private.collections where owner_id=person) and not exists(select 1 from app_private.activity_events where owner_id=person) and
     not exists(select 1 from app_private.request_deduplication where owner_id=person) and not exists(select 1 from app_private.rate_limit_buckets where subject=person) and
     not exists(select 1 from app_private.recovery_sessions where owner_id=person) and not exists(select 1 from app_private.email_outbox where subject_id=person) then
     delete from app_private.profiles where user_id=person;
     update app_private.maintenance_jobs set step=2 where id=job.id;
    end if;$new$);
 body:=replace(body,$old$if exists(select 1 from app_private.profiles where user_id=person) or exists(select 1 from app_private.quizzes where owner_id=person) then$old$,
 $new$if not app_private.auth_absent(person) or exists(select 1 from app_private.profiles where user_id=person) or exists(select 1 from app_private.quizzes where owner_id=person) then$new$);
 execute body;
end $migration$;
