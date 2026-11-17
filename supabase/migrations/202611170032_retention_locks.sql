-- SELECT FOR UPDATE in bounded SKIP LOCKED cleanup requires UPDATE privilege;
-- these tables remain private, forced-RLS and reachable only through operators.
grant update on app_private.email_send_reservations,app_private.recovery_sessions to quizforge_operator;
do $migration$declare body text;begin
 select pg_get_functiondef('app_private.retention_slice()'::regprocedure) into body;
 body:=replace(body,$old$a.status<>'completed' and a.expires_at<=now()$old$,
 $new$((a.status='in_progress' and a.expires_at<=now()) or (a.status<>'completed' and a.expires_at<=now()-interval '7 days'))$new$);
 execute body;
end $migration$;
