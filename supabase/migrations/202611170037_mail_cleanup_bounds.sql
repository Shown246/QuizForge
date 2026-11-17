-- The older mail worker may still perform cleanup. Keep that path bounded and
-- use the same terminal-metadata clock as lifecycle retention.
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_mail(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$where state in ('pending','leased') and expires_at<=now()+interval '5 minutes';$old$,
 $new$where id in(select id from app_private.email_outbox where state in ('pending','leased') and expires_at<=now()+interval '5 minutes' order by expires_at,id for update skip locked limit 100);$new$);
 body:=replace(body,$old$where state='leased' and lease_until<=now() and attempts>=3;$old$,
 $new$where id in(select id from app_private.email_outbox where state='leased' and lease_until<=now() and attempts>=3 order by lease_until,id for update skip locked limit 100);$new$);
 body:=replace(body,$old$delete from app_private.email_outbox where state not in ('pending','leased') and created_at<now()-interval '7 days';$old$,
 $new$delete from app_private.email_outbox where id in(select id from app_private.email_outbox where state not in ('pending','leased') and updated_at<now()-interval '7 days' order by updated_at,id for update skip locked limit 100);$new$);
 body:=replace(body,$old$delete from app_private.email_send_reservations where reserved_at<now()-interval '24 hours';$old$,
 $new$delete from app_private.email_send_reservations where id in(select id from app_private.email_send_reservations where reserved_at<now()-interval '24 hours' order by reserved_at,id for update skip locked limit 100);$new$);
 execute body;
end $migration$;
