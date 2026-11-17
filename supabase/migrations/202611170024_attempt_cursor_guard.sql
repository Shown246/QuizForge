-- Explicit grouping avoids JSON operators binding a cursor key as JSON input.
do $migration$
declare definition text;
begin
 select pg_get_functiondef('public.quizforge_attempts(jsonb)'::regprocedure) into definition;
 definition:=replace(definition, $$input->'cursor'-array['completedAt','id']$$, $$(input->'cursor')-array['completedAt','id']$$);
 execute definition;
end $migration$;
