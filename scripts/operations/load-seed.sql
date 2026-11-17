-- Session-local helpers only. Fixture preparation invokes the real restricted
-- RPCs with the synthetic owner's claims. Clearing ONLY that fixture's throttle
-- buckets keeps bulk preparation separate from the subsequently measured load;
-- runtime scenarios retain normal rate limits and use real Auth/HTTP sessions.
create function pg_temp.load_call(name text, person uuid, input jsonb) returns jsonb language plpgsql as $$
declare result jsonb;
begin
 delete from app_private.rate_limit_buckets where subject=person;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',person,'role','authenticated')::text,true);
 if name='collections' then result:=public.quizforge_collections(input);
 elsif name='quizzes' then result:=public.quizforge_quizzes(input);
 elsif name='attempts' then result:=public.quizforge_attempts(input);
 else raise exception 'UNKNOWN_FIXTURE_OPERATION';end if;
 if result?'error' then raise exception 'FIXTURE_OPERATION_FAILED';end if;
 return result;
end $$;

create function pg_temp.load_owner(person uuid, quizzes_count integer, attempts_count integer) returns jsonb language plpgsql as $$
declare collection jsonb; quiz jsonb; current_version jsonb; attempt jsonb; submitted jsonb;
 document jsonb; questions jsonb; answers jsonb; result jsonb:='[]'::jsonb;
 quiz_index integer; version_index integer; attempt_index integer;
begin
 collection:=(pg_temp.load_call('collections',person,jsonb_build_object('operation','create','key',gen_random_uuid(),'name','Capacity fixture')))->'data';
 for quiz_index in 1..quizzes_count loop
  for version_index in 1..2 loop
   select jsonb_agg(jsonb_build_object('text',format('Capacity question %s, quiz %s, version %s. ',n,quiz_index,version_index)||repeat('A private study question with code and বাংলা explanation. ',4),
     'options',jsonb_build_array('First option','Second option','Third option'),'correctAnswerIndex',(n+version_index)%3,
     'explanation',repeat('The stored version preserves this explanation. ',4)) order by n)
   into questions from generate_series(1,20) n;
   document:=jsonb_build_object('schemaVersion',1,'questions',questions);
   if version_index=1 then
    quiz:=(pg_temp.load_call('quizzes',person,jsonb_build_object('operation','create','key',gen_random_uuid(),'collectionId',collection->'id','title',format('Capacity quiz %s',quiz_index),'document',document)))->'data';
    current_version:=quiz;
   else
    current_version:=(pg_temp.load_call('quizzes',person,jsonb_build_object('operation','version','id',quiz->'id','key',gen_random_uuid(),'expectedRevision',1,'baseVersionId',quiz->'versionId','document',document)))->'data';
   end if;
   for attempt_index in 1..(attempts_count/2) loop
    attempt:=(pg_temp.load_call('attempts',person,jsonb_build_object('operation','start','id',quiz->'id','key',gen_random_uuid(),'expectedVersionId',current_version->'versionId','mode','exam')))->'data';
    select jsonb_agg(jsonb_build_object('questionId',q->'id','selectedOptionIndex',case when n%7=0 then null when n%3=0 then ((n+version_index)%3)::int else ((n+version_index+1)%3)::int end) order by n)
    into answers from jsonb_array_elements(attempt->'questions') with ordinality e(q,n);
    submitted:=(pg_temp.load_call('attempts',person,jsonb_build_object('operation','submit','id',attempt->'id','confirmUnanswered',true,'answers',answers)))->'data';
    if (submitted->>'correctCount')::int<>6 or (submitted->>'unansweredCount')::int<>2 or (submitted->>'totalCount')::int<>20 then raise exception 'FIXTURE_SCORING_MISMATCH';end if;
   end loop;
  end loop;
  result:=result||jsonb_build_array(jsonb_build_object('id',quiz->'id','versionId',current_version->'versionId','revision',2));
 end loop;
 delete from app_private.rate_limit_buckets where subject=person;
 return jsonb_build_object('collectionId',collection->'id','quizzes',result);
end $$;
