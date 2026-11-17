-- M3: positive disclosure projections and one caller-JWT transaction per operation.
create function app_private.attempt_summary(a app_private.attempts) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',a.id,'quizId',a.quiz_id,'versionId',a.quiz_version_id,
 'title',a.title_snapshot,'mode',a.mode,'status',a.status,'startedAt',a.started_at,
 'expiresAt',a.expires_at,'completedAt',a.completed_at,'correctCount',a.correct_count,
 'incorrectCount',a.incorrect_count,'unansweredCount',a.unanswered_count,
 'totalCount',a.total_count,'scoringVersion',a.scoring_version);
$$;
create function app_private.checked_feedback(answer app_private.attempt_answers, question jsonb) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('questionId',answer.question_id,
 'selectedOptionIndex',answer.selected_option_index,'isCorrect',answer.is_correct,
 'correctAnswerIndex',question->'correctAnswerIndex','explanation',question->'explanation','checkedAt',answer.checked_at));
$$;
-- RLS hides deleting quizzes. This trusted guard reveals only key unavailability.
create function app_private.attempt_key_unavailable(retry_key uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.attempts a join app_private.quizzes q on q.id=a.quiz_id
 where a.owner_id=auth.uid() and a.start_key=retry_key and q.status<>'active');
$$;
revoke all on function app_private.attempt_summary(app_private.attempts),app_private.checked_feedback(app_private.attempt_answers,jsonb),app_private.attempt_key_unavailable(uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.attempt_summary(app_private.attempts),app_private.checked_feedback(app_private.attempt_answers,jsonb),app_private.attempt_key_unavailable(uuid) to quizforge_learner;

grant create on schema public to quizforge_learner;
create function public.quizforge_attempts(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 caller uuid:=app_private.account_gate(); op text:=input->>'operation';
 quiz app_private.quizzes; attempt app_private.attempts; ver app_private.quiz_versions;
 answer app_private.attempt_answers; question jsonb; entry jsonb;
 target_quiz uuid; resource uuid; old_collection uuid; retry_key uuid; request_hash text;
 target_question uuid; choice integer; answers jsonb; answer_hash text; items jsonb; feedback jsonb;
 correct integer; incorrect integer; unanswered integer; page_size integer;
 cursor_time timestamptz; cursor_id uuid; next_cursor jsonb;
begin
 if input is null or jsonb_typeof(input)<>'object' or octet_length(input::text)>65536 or op is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op not in ('start','read','check','submit','results','history') or exists(select 1 from jsonb_object_keys(input) k where k<>all(case op
 when 'start' then array['operation','id','key','mode','expectedVersionId']
 when 'check' then array['operation','id','questionId','selectedOptionIndex']
 when 'submit' then array['operation','id','answers','confirmUnanswered']
 when 'history' then array['operation','id','cursor','limit'] else array['operation','id'] end)) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 resource:=(input->>'id')::uuid;
 if resource is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op='start' then
  retry_key:=(input->>'key')::uuid;
  if retry_key is null or jsonb_typeof(input->'mode') is distinct from 'string' or input->>'mode' not in ('practice','exam') or (input->>'expectedVersionId')::uuid is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  request_hash:=app_private.digest('request',input-'key');
  perform pg_advisory_xact_lock(hashtextextended('attempt-start:'||caller::text||retry_key::text,0));
  if app_private.attempt_key_unavailable(retry_key) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
  target_quiz:=resource;
 elsif op='history' then target_quiz:=resource;
 else
  select a.quiz_id into target_quiz from app_private.attempts a where a.id=resource and a.owner_id=caller;
  if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 end if;
 select q.collection_id into old_collection from app_private.quizzes q where q.id=target_quiz and q.owner_id=caller and q.status='active';
 if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 perform app_private.lock_resources(array[old_collection],target_quiz,case when op not in ('start','history') then resource end);
 select * into quiz from app_private.quizzes q where q.id=target_quiz and q.owner_id=caller and q.status='active';
 if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 if quiz.collection_id<>old_collection then raise exception using errcode='PT409',message='EDIT_CONFLICT';end if;
 if op='history' then
  if not app_private.throttle('read') then return jsonb_build_object('error','RATE_LIMITED');end if;
  if input?'limit' and (jsonb_typeof(input->'limit')<>'number' or input->>'limit' !~ '^[0-9]+$') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  page_size:=coalesce((input->>'limit')::integer,20);
  if page_size not between 1 and 100 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if input?'cursor' then
   if jsonb_typeof(input->'cursor')<>'object' or input->'cursor'-array['completedAt','id']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   cursor_time:=(input->'cursor'->>'completedAt')::timestamptz;cursor_id:=(input->'cursor'->>'id')::uuid;
   if cursor_time is null or not isfinite(cursor_time) or cursor_id is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  end if;
  with page as (select a.*,row_number() over(order by a.completed_at desc,a.id desc) n from app_private.attempts a
   where a.owner_id=caller and a.quiz_id=quiz.id and a.status='completed' and (cursor_time is null or (a.completed_at,a.id)<(cursor_time,cursor_id))
   order by a.completed_at desc,a.id desc limit page_size+1)
  select coalesce(jsonb_agg(app_private.attempt_summary(a) order by p.completed_at desc,p.id desc) filter(where p.n<=page_size),'[]'::jsonb),
   case when max(p.n)>page_size then (select jsonb_build_object('completedAt',completed_at,'id',id) from page where n=page_size) end
   into items,next_cursor from page p join app_private.attempts a on a.id=p.id;
  return jsonb_build_object('data',items,'pageInfo',jsonb_build_object('nextCursor',next_cursor));
 end if;
 if op='start' then
  select * into attempt from app_private.attempts a where a.owner_id=caller and a.start_key=retry_key;
  if found then
   if attempt.start_hash<>request_hash then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;
  else
   if quiz.current_version_id<>(input->>'expectedVersionId')::uuid then raise exception using errcode='PT409',message='QUIZ_UPDATED';end if;
   if not app_private.throttle('start') then return jsonb_build_object('error','RATE_LIMITED');end if;
   insert into app_private.attempts(owner_id,quiz_id,quiz_version_id,mode,start_key,start_hash,title_snapshot)
    values(caller,quiz.id,quiz.current_version_id,input->>'mode',retry_key,request_hash,quiz.title) returning * into attempt;
   insert into app_private.activity_events(owner_id,event_name,operation_id,attributes)
    values(caller,'attempt_started',attempt.id,jsonb_build_object('mode',attempt.mode));
  end if;
 else
  select * into attempt from app_private.attempts a where a.id=resource and a.owner_id=caller;
  if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 end if;
 if op in ('read','results') and not app_private.throttle('read') then return jsonb_build_object('error','RATE_LIMITED');end if;
 if attempt.status='completed' and op in ('read','start') then return jsonb_build_object('data',app_private.attempt_summary(attempt));end if;
 if op<>'submit' and attempt.status<>'completed' and (attempt.status='expired' or attempt.expires_at<=clock_timestamp()) then raise exception using errcode='PT410',message='ATTEMPT_EXPIRED';end if;
 if op='results' and attempt.status<>'completed' then raise exception using errcode='PT409',message='NOT_COMPLETED';end if;
 select * into strict ver from app_private.quiz_versions v where v.id=attempt.quiz_version_id and v.quiz_id=attempt.quiz_id and v.owner_id=caller;
 if op in ('start','read') then
  select jsonb_agg(jsonb_build_object('id',q->'id','position',n,'text',q->'text','options',q->'options') order by n)
   into items from jsonb_array_elements(ver.questions) with ordinality e(q,n);
  if attempt.mode='practice' then
   select coalesce(jsonb_agg(app_private.checked_feedback(a,q) order by n),'[]'::jsonb) into feedback
   from jsonb_array_elements(ver.questions) with ordinality e(q,n) join app_private.attempt_answers a on a.attempt_id=attempt.id and a.question_id=(q->>'id')::uuid and a.checked_at is not null;
  end if;
  return jsonb_build_object('data',jsonb_build_object('id',attempt.id,'quizId',attempt.quiz_id,'versionId',attempt.quiz_version_id,'versionNumber',ver.version_number,
   'title',attempt.title_snapshot,'mode',attempt.mode,'status','in_progress','startedAt',attempt.started_at,'expiresAt',attempt.expires_at,'questions',items))
   || case when attempt.mode='practice' then jsonb_build_object('checked',feedback) else '{}'::jsonb end;
 end if;
 if op='check' then
  if attempt.status='completed' then raise exception using errcode='PT409',message='ATTEMPT_ALREADY_COMPLETED';end if;
  if attempt.mode<>'practice' then raise exception using errcode='PT403',message='CHECK_NOT_ALLOWED';end if;
  target_question:=(input->>'questionId')::uuid;
  select q into question from jsonb_array_elements(ver.questions) q where q->>'id'=target_question::text;
  if question is null or jsonb_typeof(input->'selectedOptionIndex') is distinct from 'number' or input->>'selectedOptionIndex' !~ '^[0-9]+$' then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
  choice:=(input->>'selectedOptionIndex')::integer;
  if choice<0 or choice>=jsonb_array_length(question->'options') then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
  select * into answer from app_private.attempt_answers a where a.attempt_id=attempt.id and a.question_id=target_question and a.checked_at is not null;
  if found then
   if answer.selected_option_index<>choice then return jsonb_build_object('error','ANSWER_LOCKED','details',jsonb_build_object('questionId',target_question,'selectedOptionIndex',answer.selected_option_index));end if;
  else
   if not app_private.throttle('check') then return jsonb_build_object('error','RATE_LIMITED');end if;
   insert into app_private.attempt_answers(attempt_id,owner_id,question_id,selected_option_index,checked_at,is_correct)
    values(attempt.id,caller,target_question,choice,clock_timestamp(),choice=(question->>'correctAnswerIndex')::integer) returning * into answer;
  end if;
  return jsonb_build_object('data',app_private.checked_feedback(answer,question));
 end if;
 if op='submit' then
  if jsonb_typeof(input->'answers') is distinct from 'array' or jsonb_array_length(input->'answers')<>ver.question_count or jsonb_typeof(input->'confirmUnanswered') is distinct from 'boolean' then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
  for entry in select value from jsonb_array_elements(input->'answers') loop
   if jsonb_typeof(entry)<>'object' or entry-array['questionId','selectedOptionIndex']<>'{}'::jsonb or jsonb_typeof(entry->'questionId') is distinct from 'string' or not(entry?'selectedOptionIndex') then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
   target_question:=(entry->>'questionId')::uuid;
   select q into question from jsonb_array_elements(ver.questions) q where q->>'id'=target_question::text;
   if question is null or (entry->'selectedOptionIndex'<>'null'::jsonb and (jsonb_typeof(entry->'selectedOptionIndex')<>'number' or entry->>'selectedOptionIndex' !~ '^[0-9]+$')) then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
   choice:=(entry->>'selectedOptionIndex')::integer;
   if choice is not null and (choice<0 or choice>=jsonb_array_length(question->'options')) then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
  end loop;
  if (select count(distinct (e->>'questionId')::uuid) from jsonb_array_elements(input->'answers') e)<>ver.question_count then raise exception using errcode='PT422',message='INVALID_ANSWER';end if;
  select jsonb_agg(jsonb_build_object('questionId',q->'id','selectedOptionIndex',e->'selectedOptionIndex') order by n) into answers
   from jsonb_array_elements(ver.questions) with ordinality v(q,n) join jsonb_array_elements(input->'answers') e on (e->>'questionId')::uuid=(q->>'id')::uuid;
  answer_hash:=app_private.digest('answers',answers);
  if attempt.status='completed' then
   if attempt.submission_hash<>answer_hash then raise exception using errcode='PT409',message='ATTEMPT_ALREADY_COMPLETED';end if;
   return jsonb_build_object('data',app_private.attempt_summary(attempt));
  end if;
  if attempt.status='expired' or attempt.expires_at<=clock_timestamp() then raise exception using errcode='PT410',message='ATTEMPT_EXPIRED';end if;
  if exists(select 1 from app_private.attempt_answers a join jsonb_array_elements(answers) e on a.question_id=(e->>'questionId')::uuid where a.attempt_id=attempt.id and a.checked_at is not null and a.selected_option_index is distinct from (e->>'selectedOptionIndex')::integer) then return jsonb_build_object('error','ANSWER_LOCKED');end if;
  select count(*) filter(where e->'selectedOptionIndex'='null'::jsonb) into unanswered from jsonb_array_elements(answers) e;
  if unanswered>0 and not(input->>'confirmUnanswered')::boolean then return jsonb_build_object('error','UNANSWERED_CONFIRMATION_REQUIRED','details',jsonb_build_object('unansweredCount',unanswered));end if;
  if not app_private.throttle('submit') then return jsonb_build_object('error','RATE_LIMITED');end if;
  insert into app_private.attempt_answers(attempt_id,owner_id,question_id,selected_option_index,is_correct)
   select attempt.id,caller,(q->>'id')::uuid,(e->>'selectedOptionIndex')::integer,coalesce((e->>'selectedOptionIndex')::integer=(q->>'correctAnswerIndex')::integer,false)
   from jsonb_array_elements(ver.questions) q join jsonb_array_elements(answers) e on q->>'id'=e->>'questionId'
   on conflict(attempt_id,question_id) do update set selected_option_index=excluded.selected_option_index,is_correct=excluded.is_correct where app_private.attempt_answers.checked_at is null;
  select count(*) filter(where a.is_correct),count(*) filter(where a.selected_option_index is not null and not a.is_correct) into correct,incorrect from app_private.attempt_answers a where a.attempt_id=attempt.id;
  update app_private.attempts a set status='completed',completed_at=clock_timestamp(),submission_hash=answer_hash,correct_count=correct,incorrect_count=incorrect,unanswered_count=unanswered,total_count=ver.question_count,scoring_version=1 where a.id=attempt.id returning * into attempt;
  insert into app_private.activity_events(owner_id,event_name,operation_id,attributes) values(caller,'attempt_completed',attempt.id,jsonb_build_object('mode',attempt.mode));
  return jsonb_build_object('data',app_private.attempt_summary(attempt));
 end if;
 -- Completed review: selections and pinned content; stored counts remain authoritative.
 select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',q->'id','position',n,'text',q->'text','options',q->'options','correctAnswerIndex',q->'correctAnswerIndex','explanation',q->'explanation'))
  ||jsonb_build_object('selectedOptionIndex',a.selected_option_index,'isCorrect',a.is_correct) order by n) into items
  from jsonb_array_elements(ver.questions) with ordinality e(q,n) join app_private.attempt_answers a on a.attempt_id=attempt.id and a.question_id=(q->>'id')::uuid;
 return jsonb_build_object('data',app_private.attempt_summary(attempt)||jsonb_build_object('versionNumber',ver.version_number,'questions',items));
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
 raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_attempts(jsonb) owner to quizforge_learner;
revoke create on schema public from quizforge_learner;
revoke all on function public.quizforge_attempts(jsonb) from public,anon,service_role;
grant execute on function public.quizforge_attempts(jsonb) to authenticated;
