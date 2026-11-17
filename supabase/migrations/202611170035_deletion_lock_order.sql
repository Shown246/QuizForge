-- Throttles are row writes too. Like quiz authoring, acquire the collection and
-- quiz gates before the write bucket, avoiding a move/delete lock inversion.
grant create on schema app_private to quizforge_learner;
create function app_private.deletion_write_allowed() returns boolean language sql security definer set search_path='' as $$select app_private.throttle('write');$$;
alter function app_private.deletion_write_allowed() owner to quizforge_learner;
revoke all on function app_private.deletion_write_allowed() from public,anon,authenticated,service_role;
grant execute on function app_private.deletion_write_allowed() to quizforge_operator;
revoke create on schema app_private from quizforge_learner;
do $migration$declare body text;begin
 select pg_get_functiondef('public.quizforge_deletions(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$if not app_private.throttle(case op when 'delete' then 'write' else 'read' end) then$old$,$new$if op='status' and not app_private.throttle('read') then$new$);
 execute body;
 select pg_get_functiondef('app_private.quiz_deletion(jsonb)'::regprocedure) into body;
 body:=replace(body,$old$update app_private.quizzes set status='deleting',revision=revision+1,updated_at=now() where id=item.id;$old$,
 $new$if not app_private.deletion_write_allowed() then return jsonb_build_object('error','RATE_LIMITED');end if;
 update app_private.quizzes set status='deleting',revision=revision+1,updated_at=now() where id=item.id;$new$);
 execute body;
 select pg_get_functiondef('app_private.retention_slice()'::regprocedure) into body;
 body:=replace(body,$old$from app_private.quizzes q where q.id=resource_id and q.status='deleting'$old$,$new$from app_private.quizzes pending_quiz where pending_quiz.id=resource_id and pending_quiz.status='deleting'$new$);
 execute body;
end $migration$;
