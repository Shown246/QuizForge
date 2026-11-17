-- Idle deployments must also expire counters. Keep seven UTC dates, rather
-- than relying on a later learner write to trigger opportunistic cleanup.
do $migration$declare body text;begin
 select pg_get_functiondef('app_private.retention_slice()'::regprocedure) into body;
 if position('operational_metrics' in body)>0 then raise exception 'Unexpected metric retention baseline';end if;
 body:=regexp_replace(body,$pattern$\mbegin\M$pattern$,$replacement$begin
 delete from app_private.operational_metrics where ctid in(select ctid from app_private.operational_metrics where day<=(now() at time zone 'UTC')::date-7 order by day,action,outcome limit 100);
$replacement$,'i');
 execute body;
 select pg_get_functiondef('public.quizforge_operations(jsonb)'::regprocedure) into body;
 if position($old$where day<(now() at time zone 'UTC')::date-7$old$ in body)=0 then raise exception 'Unexpected metric cleanup baseline';end if;
 body:=replace(body,$old$where day<(now() at time zone 'UTC')::date-7$old$,$new$where day<=(now() at time zone 'UTC')::date-7$new$);
 execute body;
end $migration$;
