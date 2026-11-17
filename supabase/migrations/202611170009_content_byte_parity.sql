-- Measure compact canonical external content, excluding generated IDs and blank
-- explanations. JSONB's display whitespace is not part of the content contract.
do $$declare definition text;begin
 select pg_get_functiondef('app_private.valid_questions(jsonb,boolean)'::regprocedure) into definition;
 definition:=replace(definition,'octet_length(questions::text)>2097152','octet_length(app_private.canonical(app_private.content_payload(questions)))>2097152');
 execute definition;
end $$;
