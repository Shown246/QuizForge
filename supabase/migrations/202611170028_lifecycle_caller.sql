-- Match the hosted-safe claim helper established by migration 006. Managed Auth
-- schema grants are not controlled by the application migration account.
grant execute on function app_private.caller_id() to quizforge_operator;
do $$declare definition text;begin
 select pg_get_functiondef('app_private.quiz_deletion(jsonb)'::regprocedure) into definition;
 execute replace(definition,'auth.uid()','app_private.caller_id()');
end $$;
