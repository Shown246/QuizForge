-- Operators may target a known job for a bounded retry/drill. Normal scheduled
-- invocations omit jobId; learner sessions still cannot call this RPC.
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_maintenance(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$where (state in ('pending','failed') and next_attempt_at<=now()) or (state='leased' and lease_until<=now()) order by next_attempt_at,id$old$,
 $new$where ((state in ('pending','failed') and next_attempt_at<=now()) or (state='leased' and lease_until<=now())) and (not input?'jobId' or id=(input->>'jobId')::uuid) order by next_attempt_at,id$new$);
 execute body;
end $migration$;
