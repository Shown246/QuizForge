-- Keep table-specific predicates explicit. Retired-key protection belongs only
-- to request receipts, never rate buckets (which have no operation/resource).
create or replace function app_private.retention_slice() returns void language plpgsql set search_path='' as $$
declare ids uuid[]; target app_private.quizzes;
begin
 select quiz.* into target from app_private.quizzes quiz where exists(select 1 from app_private.attempts a where a.quiz_id=quiz.id and
  ((a.status='in_progress' and a.expires_at<=now()) or (a.status<>'completed' and a.expires_at<=now()-interval '7 days'))) order by quiz.id limit 1;
 if found and pg_try_advisory_xact_lock(hashtextextended('account:'||target.owner_id::text,0)) then
  perform 1 from app_private.collections where id=target.collection_id for update;
  perform 1 from app_private.quizzes where id=target.id for update;
  update app_private.attempts set status='expired' where id in(select id from app_private.attempts where quiz_id=target.id and status='in_progress' and expires_at<=now() order by id for update skip locked limit 100);
  select array_agg(id) into ids from(select id from app_private.attempts where quiz_id=target.id and status<>'completed' and expires_at<=now()-interval '7 days' order by id for update skip locked limit 100) a;
  delete from app_private.attempt_answers where attempt_id=any(ids);
  delete from app_private.attempts where id=any(ids);
 end if;
 delete from app_private.request_deduplication where ctid in(select r.ctid from app_private.request_deduplication r where r.expires_at<=now() and
  (r.operation not in ('quiz-retired','attempt-retired') or
   (not exists(select 1 from app_private.deletion_ledger d where d.kind='quiz' and d.subject_id=r.resource_id and d.owner_id=r.owner_id) and
    not exists(select 1 from app_private.quizzes pending_quiz where pending_quiz.id=r.resource_id and pending_quiz.status='deleting')))
  order by r.expires_at for update skip locked limit 100);
 delete from app_private.rate_limit_buckets where ctid in(select ctid from app_private.rate_limit_buckets where expires_at<=now() order by expires_at for update skip locked limit 100);
 update app_private.email_outbox set state='expired',ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now()
  where id in(select id from app_private.email_outbox where state in ('pending','leased') and expires_at<=now() order by expires_at,id for update skip locked limit 100);
 delete from app_private.email_send_reservations where id in(select id from app_private.email_send_reservations where reserved_at<now()-interval '24 hours' order by reserved_at,id for update skip locked limit 100);
 delete from app_private.email_outbox where id in(select id from app_private.email_outbox where state not in ('pending','leased') and updated_at<now()-interval '7 days' order by updated_at,id for update skip locked limit 100);
 delete from app_private.activity_events where id in(select id from app_private.activity_events where occurred_at<now()-interval '90 days' order by occurred_at,id for update skip locked limit 100);
 delete from app_private.recovery_sessions where session_id in(select session_id from app_private.recovery_sessions where app_private.session_ended(session_id) order by created_at,session_id for update skip locked limit 100);
 select array_agg(id) into ids from(select d.id from app_private.deletion_ledger d join app_private.maintenance_jobs j on j.deletion_id=d.id
  where j.state='complete' and greatest(d.deleted_at,j.updated_at)<now()-interval '14 days' and d.journal_confirmed_at is not null order by d.deleted_at,d.id limit 100) eligible;
 delete from app_private.maintenance_jobs where deletion_id=any(ids) and state='complete';
 delete from app_private.deletion_ledger where id=any(ids) and not exists(select 1 from app_private.maintenance_jobs where deletion_id=app_private.deletion_ledger.id);
end $$;
