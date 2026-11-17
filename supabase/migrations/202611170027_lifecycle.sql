-- Lifecycle authority is separate from learner content authority. Only narrow
-- caller-bound helpers may mark deletion; operational RPCs are service-only.
grant create on schema app_private to quizforge_operator;
do $$declare t text;begin
 foreach t in array array['profiles','collections','quizzes','quiz_versions','attempts','attempt_answers','activity_events','request_deduplication','rate_limit_buckets'] loop
  execute format('grant select,insert,update,delete on app_private.%I to quizforge_operator',t);
  execute format('create policy operator_lifecycle on app_private.%I to quizforge_operator using(true) with check(true)',t);
 end loop;
end $$;
grant execute on function app_private.digest(text,jsonb),app_private.guard_attempt(),app_private.guard_answer(),app_private.assert_current_version(),app_private.immutable_version() to quizforge_operator;
grant usage on schema auth to quizforge_operator;
grant execute on function auth.uid() to quizforge_operator;
alter table app_private.maintenance_jobs add column last_error text check(last_error in ('JOURNAL_UNAVAILABLE','AUTH_UNAVAILABLE','STEP_FAILED'));
create index deletion_owner on app_private.deletion_ledger(owner_id,kind,subject_id);
create index deletion_retention on app_private.deletion_ledger(deleted_at);

create function app_private.deletion_status(j app_private.maintenance_jobs) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',j.id,'kind',j.kind,'state',j.state,'step',j.step,'attempts',j.attempts,'createdAt',j.created_at,'updatedAt',j.updated_at,'nextAttemptAt',j.next_attempt_at,'error',j.last_error);
$$;
revoke all on function app_private.deletion_status(app_private.maintenance_jobs) from public,anon,authenticated,service_role;
grant execute on function app_private.deletion_status(app_private.maintenance_jobs) to quizforge_operator;

-- This private exception can see deleting quizzes and owned job receipts, but
-- accepts no caller identity and returns no content. The public learner wrapper
-- has already acquired the verified, non-recovery account gate and throttle.
create function app_private.quiz_deletion(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); item app_private.quizzes; ledger app_private.deletion_ledger; job app_private.maintenance_jobs; cid uuid; request_hash text; retry_key uuid;
begin
 if caller is null then raise exception using errcode='PT401',message='UNAUTHENTICATED';end if;
 if input->>'operation'='status' then
  select j.* into job from app_private.maintenance_jobs j join app_private.deletion_ledger d on d.id=j.deletion_id where j.id=(input->>'id')::uuid and d.owner_id=caller and d.kind='quiz';
  if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
  return jsonb_build_object('data',app_private.deletion_status(job));
 end if;
 retry_key:=(input->>'key')::uuid; request_hash:=app_private.digest('request',input-'key');
 perform pg_advisory_xact_lock(hashtextextended('quiz-delete:'||caller::text||(input->>'id'),0));
 select * into ledger from app_private.deletion_ledger where owner_id=caller and kind='quiz' and subject_id=(input->>'id')::uuid and request_key=retry_key;
 if found then
  if ledger.payload_hash<>request_hash then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;
  select * into job from app_private.maintenance_jobs where deletion_id=ledger.id;
  return jsonb_build_object('data',app_private.deletion_status(job));
 end if;
 select collection_id into cid from app_private.quizzes where id=(input->>'id')::uuid and owner_id=caller and status='active';
 if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 perform 1 from app_private.collections where id=cid and owner_id=caller for update;
 select * into item from app_private.quizzes where id=(input->>'id')::uuid and owner_id=caller and status='active' for update;
 if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 if item.collection_id<>cid or item.revision<>(input->>'expectedRevision')::integer then raise exception using errcode='PT409',message='EDIT_CONFLICT';end if;
 update app_private.quizzes set status='deleting',revision=revision+1,updated_at=now() where id=item.id;
 insert into app_private.deletion_ledger(subject_id,kind,owner_id,request_key,payload_hash) values(item.id,'quiz',caller,retry_key,request_hash) returning * into ledger;
 insert into app_private.maintenance_jobs(kind,subject_id,deletion_id) values('quiz_purge',item.id,ledger.id) returning * into job;
 return jsonb_build_object('data',app_private.deletion_status(job));
end $$;
alter function app_private.quiz_deletion(jsonb) owner to quizforge_operator;
revoke all on function app_private.quiz_deletion(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.quiz_deletion(jsonb) to quizforge_learner;

grant create on schema public to quizforge_learner;
create function public.quizforge_deletions(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid:=app_private.account_gate(); op text:=input->>'operation';
begin
 if input is null or jsonb_typeof(input)<>'object' or octet_length(input::text)>2048 or op is null or op not in ('delete','status') or
 input-(case op when 'delete' then array['operation','id','key','expectedRevision','confirm'] else array['operation','id'] end)<>'{}'::jsonb or (input->>'id')::uuid is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op='delete' and ((input->>'key')::uuid is null or input->'confirm' is distinct from 'true'::jsonb or jsonb_typeof(input->'expectedRevision') is distinct from 'number' or input->>'expectedRevision' !~ '^[1-9][0-9]*$') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if not app_private.throttle(case op when 'delete' then 'write' else 'read' end) then return jsonb_build_object('error','RATE_LIMITED');end if;
 return app_private.quiz_deletion(input);
exception when invalid_text_representation or numeric_value_out_of_range then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_deletions(jsonb) owner to quizforge_learner;
revoke all on function public.quizforge_deletions(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_deletions(jsonb) to authenticated;
revoke create on schema public from quizforge_learner;

-- Account requests cannot be invoked directly by a learner JWT. The server
-- verifies the current session's recent password proof before this service RPC.
grant create on schema public to quizforge_operator;
create function public.quizforge_account_delete(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare subject uuid:=(input->>'ownerId')::uuid; retry_key uuid:=(input->>'key')::uuid; ledger app_private.deletion_ledger; job app_private.maintenance_jobs; hash text;
begin
 if input is null or jsonb_typeof(input)<>'object' or input-array['ownerId','key','confirm']<>'{}'::jsonb or subject is null or retry_key is null or input->'confirm' is distinct from 'true'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 perform app_private.lock_account_deletion(subject);
 hash:=app_private.digest('request',input-'key');
 select * into ledger from app_private.deletion_ledger where kind='account' and subject_id=subject;
 if found then
  if ledger.request_key<>retry_key or ledger.payload_hash<>hash then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;
  select * into job from app_private.maintenance_jobs where deletion_id=ledger.id;
  return jsonb_build_object('data',app_private.deletion_status(job));
 end if;
 if not exists(select 1 from app_private.profiles where user_id=subject and status='active' and verified_at is not null) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 update app_private.profiles set status='deleting',updated_at=now() where user_id=subject;
 update app_private.email_outbox set state='cancelled',ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now() where subject_id=subject and state in ('pending','leased');
 insert into app_private.deletion_ledger(subject_id,kind,owner_id,request_key,payload_hash) values(subject,'account',subject,retry_key,hash) returning * into ledger;
 insert into app_private.maintenance_jobs(kind,subject_id,deletion_id) values('account_purge',subject,ledger.id) returning * into job;
 return jsonb_build_object('data',app_private.deletion_status(job));
end $$;
alter function public.quizforge_account_delete(jsonb) owner to quizforge_operator;
revoke all on function public.quizforge_account_delete(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_account_delete(jsonb) to service_role;

-- Purge one bounded slice. The caller holds account and (for quiz deletion)
-- collection/quiz gates. Return false until all slices are committed.
create function app_private.purge_quiz(subject uuid, person uuid) returns boolean language plpgsql set search_path='' as $$
declare ids uuid[];
begin
 if not exists(select 1 from app_private.quizzes where id=subject and owner_id=person) then return true;end if;
 update app_private.quizzes set status='deleting' where id=subject and owner_id=person and status<>'deleting';
 select array_agg(id) into ids from (select id from app_private.attempts where quiz_id=subject and owner_id=person order by id for update limit 100) a;
 if cardinality(ids)>0 then
  insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome,expires_at)
   select owner_id,'attempt-retired',quiz_id,start_key,start_hash,'{}'::jsonb,'infinity'::timestamptz from app_private.attempts where id=any(ids)
   on conflict do nothing;
  delete from app_private.attempt_answers where attempt_id=any(ids);
  delete from app_private.attempts where id=any(ids);
  return false;
 end if;
 update app_private.quizzes set current_version_id=null where id=subject and owner_id=person and current_version_id is not null;
 delete from app_private.quiz_versions where id in(select id from app_private.quiz_versions where quiz_id=subject and owner_id=person order by id limit 100);
 if exists(select 1 from app_private.quiz_versions where quiz_id=subject and owner_id=person) then return false;end if;
 -- Remove content-bearing authoring receipts; retain only retired UUID keys.
 insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome,expires_at)
  select owner_id,'quiz-retired',id,create_key,create_hash,'{}'::jsonb,now()+interval '14 days' from app_private.quizzes where id=subject and owner_id=person on conflict do nothing;
 delete from app_private.request_deduplication where owner_id=person and resource_id=subject and operation not in ('quiz-retired','attempt-retired');
 update app_private.request_deduplication set expires_at=now()+interval '14 days' where owner_id=person and resource_id=subject and operation='attempt-retired';
 delete from app_private.quizzes where id=subject and owner_id=person;
 return true;
end $$;
alter function app_private.purge_quiz(uuid,uuid) owner to quizforge_operator;
revoke all on function app_private.purge_quiz(uuid,uuid) from public,anon,authenticated,service_role,quizforge_learner;
grant execute on function app_private.purge_quiz(uuid,uuid) to quizforge_operator;

create function public.quizforge_maintenance(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare op text:=input->>'operation'; job app_private.maintenance_jobs; ledger app_private.deletion_ledger; q app_private.quizzes; result jsonb; person uuid; ok boolean;
begin
 if input is null or jsonb_typeof(input)<>'object' or octet_length(input::text)>4096 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op='claim' then
  -- One lease per invocation; external IO occurs after this transaction commits.
  with due as (select id from app_private.maintenance_jobs where (state in ('pending','failed') and next_attempt_at<=now()) or (state='leased' and lease_until<=now()) order by next_attempt_at,id for update skip locked limit 1)
  update app_private.maintenance_jobs j set state='leased',lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',attempts=attempts+1,updated_at=now() from due where j.id=due.id returning j.* into job;
  if not found then return jsonb_build_object('data',null);end if;
  select * into ledger from app_private.deletion_ledger where id=job.deletion_id;
  return jsonb_build_object('data',jsonb_build_object('id',job.id,'lease',job.lease_token,'kind',job.kind,'step',job.step,'subjectId',job.subject_id,
   'tombstone',case when ledger.id is not null then jsonb_build_object('version',1,'requestId',ledger.id,'kind',ledger.kind,'subjectId',ledger.subject_id,'requestedAt',ledger.deleted_at) end));
 elsif op='heartbeat' then
  if jsonb_typeof(input->'success') is distinct from 'boolean' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  insert into app_private.operational_status(name,last_success_at,last_failure_at,failure_count) values('maintenance_worker',case when (input->>'success')::boolean then now() end,case when not (input->>'success')::boolean then now() end,case when (input->>'success')::boolean then 0 else 1 end)
  on conflict(name) do update set last_success_at=coalesce(excluded.last_success_at,app_private.operational_status.last_success_at),last_failure_at=coalesce(excluded.last_failure_at,app_private.operational_status.last_failure_at),failure_count=case when excluded.failure_count=0 then 0 else app_private.operational_status.failure_count+1 end,updated_at=now();
  return '{}'::jsonb;
 end if;
 -- Take account gate before job/row locks, consistently with request paths.
 select d.owner_id into person from app_private.maintenance_jobs j join app_private.deletion_ledger d on d.id=j.deletion_id where j.id=(input->>'id')::uuid;
 if person is not null then perform app_private.lock_account_deletion(person);end if;
 select * into job from app_private.maintenance_jobs where id=(input->>'id')::uuid and state='leased' and lease_token=(input->>'lease')::uuid and lease_until>clock_timestamp() for update;
 if not found then return jsonb_build_object('state','stale');end if;
 select * into ledger from app_private.deletion_ledger where id=job.deletion_id for update;
 if op='fail' then
  if input->>'error' not in ('JOURNAL_UNAVAILABLE','AUTH_UNAVAILABLE','STEP_FAILED') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  update app_private.maintenance_jobs set state='failed',last_error=input->>'error',next_attempt_at=now()+least(3600,30*power(2,least(attempts,7))) * interval '1 second',lease_token=null,lease_until=null,updated_at=now() where id=job.id;
  return jsonb_build_object('state','failed');
 elsif op='journal' and job.step=0 then
  if input->>'receipt' !~ '^local-v1:[0-9a-f]{64}$' or input->>'receipt' is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  update app_private.deletion_ledger set journal_receipt=input->>'receipt',journal_confirmed_at=now() where id=ledger.id;
  update app_private.maintenance_jobs set step=1 where id=job.id;
 elsif op='advance' and job.step>=1 and ledger.journal_confirmed_at is not null then
  if job.kind='quiz_purge' then
   select * into q from app_private.quizzes where id=job.subject_id and owner_id=person;
   if found then
    perform 1 from app_private.collections where id=q.collection_id and owner_id=person for update;
    perform 1 from app_private.quizzes where id=q.id and owner_id=person for update;
   end if;
   ok:=app_private.purge_quiz(job.subject_id,person);
   if ok then update app_private.maintenance_jobs set state='complete',step=2 where id=job.id;end if;
  elsif job.kind='account_purge' and job.step=1 then
   select * into q from app_private.quizzes where owner_id=person order by id limit 1 for update;
   if found then
    -- Account journal subsumes pending quiz deletions, but their jobs must not
    -- claim completion until this journal-gated workspace purge has finished.
    ok:=app_private.purge_quiz(q.id,person);
   else
    delete from app_private.collections where owner_id=person;
    delete from app_private.activity_events where owner_id=person;
    delete from app_private.request_deduplication where owner_id=person;
    delete from app_private.rate_limit_buckets where subject=person;
    delete from app_private.recovery_sessions where owner_id=person;
    delete from app_private.email_send_reservations where job_id in(select id from app_private.email_outbox where subject_id=person);
    delete from app_private.email_outbox where subject_id=person;
    delete from app_private.profiles where user_id=person;
    update app_private.maintenance_jobs set step=2 where id=job.id;
   end if;
  end if;
 elsif op='auth-removed' and job.kind='account_purge' and job.step=2 and ledger.journal_confirmed_at is not null then
  if exists(select 1 from app_private.profiles where user_id=person) or exists(select 1 from app_private.quizzes where owner_id=person) then raise exception using errcode='PT409',message='LIVE_DATA_REMAINS';end if;
  update app_private.maintenance_jobs set state='complete',step=3 where id=job.id;
 else raise exception using errcode='PT422',message='INVALID_CONTENT';
 end if;
 update app_private.maintenance_jobs set state=case when state='complete' then 'complete' else 'pending' end,lease_token=null,lease_until=null,next_attempt_at=now(),last_error=null,updated_at=now() where id=job.id returning * into job;
 return jsonb_build_object('state',job.state,'step',job.step);
end $$;
alter function public.quizforge_maintenance(jsonb) owner to quizforge_operator;
revoke all on function public.quizforge_maintenance(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_maintenance(jsonb) to service_role;
revoke create on schema public from quizforge_operator;

-- Prevent old Auth JWTs or Auth synchronization from repairing a purged profile
-- during the external-identity deletion gap. Tombstones outlive that gap.
create or replace function app_private.repair_own_profile() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from app_private.deletion_ledger where kind='account' and subject_id=app_private.caller_id()) then return;end if;
 insert into app_private.profiles(user_id,registered_at,verified_at) select id,created_at,email_confirmed_at from auth.users where id=app_private.caller_id()
 on conflict(user_id) do update set registered_at=excluded.registered_at,verified_at=excluded.verified_at,updated_at=now();
end $$;
create or replace function app_private.sync_auth_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from app_private.deletion_ledger where kind='account' and subject_id=new.id) then return new;end if;
 insert into app_private.profiles(user_id,registered_at,verified_at) values(new.id,new.created_at,new.email_confirmed_at)
 on conflict(user_id) do update set registered_at=excluded.registered_at,verified_at=excluded.verified_at,updated_at=now();return new;
end $$;

create or replace function app_private.attempt_key_unavailable(retry_key uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.attempts a join app_private.quizzes q on q.id=a.quiz_id where a.owner_id=auth.uid() and a.start_key=retry_key and q.status<>'active') or
 exists(select 1 from app_private.request_deduplication where owner_id=auth.uid() and operation='attempt-retired' and key=retry_key and expires_at>now());
$$;
create function app_private.quiz_key_unavailable(retry_key uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.quizzes where owner_id=auth.uid() and create_key=retry_key and status<>'active') or
 exists(select 1 from app_private.request_deduplication where owner_id=auth.uid() and operation='quiz-retired' and key=retry_key and expires_at>now());
$$;
revoke all on function app_private.quiz_key_unavailable(uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.quiz_key_unavailable(uuid) to quizforge_learner;
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_quizzes(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$select * into item from app_private.quizzes where owner_id=caller and create_key=retry_key and status='active';$old$,
 $new$if app_private.quiz_key_unavailable(retry_key) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
   select * into item from app_private.quizzes where owner_id=caller and create_key=retry_key and status='active';$new$);
 execute body;
end $migration$;
revoke create on schema app_private from quizforge_operator;
