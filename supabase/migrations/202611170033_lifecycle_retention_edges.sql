-- Cancel late hook enqueue/eligibility even after profile removal, and serialize
-- enqueue with the exclusive account-deletion gate without spanning SMTP IO.
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_mail(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$if op='enqueue' then$old$,$new$if op='enqueue' then
  perform pg_advisory_xact_lock_shared(hashtextextended('account:'||(input->>'subjectId')::uuid::text,0));
  if exists(select 1 from app_private.deletion_ledger where kind='account' and subject_id=(input->>'subjectId')::uuid) then return jsonb_build_object('state','cancelled');end if;$new$);
 execute body;
 select pg_get_functiondef('app_private.email_eligibility(uuid,text,text,timestamptz)'::regprocedure) into body;
 body:=replace(body,$old$select * into person from auth.users where id=subject;$old$,$new$if exists(select 1 from app_private.deletion_ledger where kind='account' and subject_id=subject) then return 'cancel';end if;
 select * into person from auth.users where id=subject;$new$);
 execute body;
 -- Avoid an unbounded receipt update/delete at the end of a large quiz purge.
 select pg_get_functiondef('app_private.purge_quiz(uuid,uuid)'::regprocedure) into body;
 body:=replace(body,$old$'{}'::jsonb,'infinity'::timestamptz from app_private.attempts$old$,$new$'{}'::jsonb,now()+interval '14 days' from app_private.attempts$new$);
 body:=replace(body,$old$delete from app_private.request_deduplication where owner_id=person and resource_id=subject and operation not in ('quiz-retired','attempt-retired');
 update app_private.request_deduplication set expires_at=now()+interval '14 days' where owner_id=person and resource_id=subject and operation='attempt-retired';$old$,
 $new$delete from app_private.request_deduplication where ctid in(select ctid from app_private.request_deduplication where owner_id=person and resource_id=subject and operation not in ('quiz-retired','attempt-retired') limit 100);
 if exists(select 1 from app_private.request_deduplication where owner_id=person and resource_id=subject and operation not in ('quiz-retired','attempt-retired')) then return false;end if;$new$);
 execute body;
 select pg_get_functiondef('app_private.retention_slice()'::regprocedure) into body;
 body:=replace(body,$old$where expires_at<=now() order by expires_at for update$old$,
 $new$where expires_at<=now() and (operation not in ('quiz-retired','attempt-retired') or (not exists(select 1 from app_private.deletion_ledger d where d.kind='quiz' and d.subject_id=resource_id and d.owner_id=owner_id) and not exists(select 1 from app_private.quizzes q where q.id=resource_id and q.status='deleting'))) order by expires_at for update$new$);
 -- Qualify the correlated owner on the ledger side; the subject is globally UUID.
 body:=replace(body,' and d.owner_id=owner_id','');
 execute body;
end $migration$;
create or replace function app_private.attempt_key_unavailable(retry_key uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.attempts a join app_private.quizzes q on q.id=a.quiz_id where a.owner_id=app_private.caller_id() and a.start_key=retry_key and q.status<>'active') or
 exists(select 1 from app_private.request_deduplication r where r.owner_id=app_private.caller_id() and r.operation='attempt-retired' and r.key=retry_key and
  (r.expires_at>now() or exists(select 1 from app_private.deletion_ledger d where d.kind='quiz' and d.subject_id=r.resource_id and d.owner_id=r.owner_id)));
$$;
create or replace function app_private.quiz_key_unavailable(retry_key uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.quizzes where owner_id=app_private.caller_id() and create_key=retry_key and status<>'active') or
 exists(select 1 from app_private.request_deduplication r where r.owner_id=app_private.caller_id() and r.operation='quiz-retired' and r.key=retry_key and
  (r.expires_at>now() or exists(select 1 from app_private.deletion_ledger d where d.kind='quiz' and d.subject_id=r.resource_id and d.owner_id=r.owner_id)));
$$;
