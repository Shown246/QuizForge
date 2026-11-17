-- Additive M2 RPC. All learner operations retain caller JWT/RLS and account locks.
alter table app_private.activity_events add column import_session_id uuid;
create index quiz_created_page on app_private.quizzes(owner_id,created_at desc,id desc);
grant create on schema public to quizforge_learner;
create function public.quizforge_quizzes(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 caller uuid:=app_private.account_gate(); op text:=input->>'operation';
 item app_private.quizzes; ver app_private.quiz_versions; old_collection uuid; destination uuid;
 resource uuid; retry_key uuid; request_hash text; saved jsonb; result jsonb;
 doc jsonb:=input->'document'; content_hash text; questions jsonb; version_id uuid;
 page_size integer; cursor_time timestamptz; cursor_id uuid; items jsonb; next_cursor jsonb;
begin
 if input is null or jsonb_typeof(input)<>'object' or octet_length(input::text)>3145728 or op is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op not in ('list','detail','editor','create','patch','version','import-started') or
 exists(select 1 from jsonb_object_keys(input) k where k<>all(case op
 when 'list' then array['operation','collectionId','cursor','limit'] when 'detail' then array['operation','id'] when 'editor' then array['operation','id']
 when 'create' then array['operation','key','title','collectionId','document','importSessionId']
 when 'patch' then array['operation','key','id','expectedRevision','title','collectionId','topic','difficulty']
 when 'version' then array['operation','key','id','expectedRevision','baseVersionId','document']
 else array['operation','importSessionId'] end)) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op='import-started' then
  resource:=(input->>'importSessionId')::uuid;
  if resource is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if exists(select 1 from app_private.activity_events where owner_id=caller and event_name='import_started' and operation_id=resource) then return jsonb_build_object('data',true);end if;
  if not app_private.throttle('write') then return jsonb_build_object('error','RATE_LIMITED');end if;
  insert into app_private.activity_events(owner_id,event_name,operation_id,import_session_id) values(caller,'import_started',resource,resource) on conflict do nothing;
  return jsonb_build_object('data',true);
 end if;
 if op in ('list','detail','editor') then
  if not app_private.throttle('read') then return jsonb_build_object('error','RATE_LIMITED');end if;
  if op='list' then
   page_size:=coalesce((input->>'limit')::integer,20);
   if page_size not between 1 and 50 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   destination:=(input->>'collectionId')::uuid;
   if destination is not null and not exists(select 1 from app_private.collections where id=destination and owner_id=caller) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
   if input?'cursor' then
    cursor_time:=(input->'cursor'->>'createdAt')::timestamptz;cursor_id:=(input->'cursor'->>'id')::uuid;
    if cursor_time is null or cursor_id is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   end if;
   with page as (
    select q.*,v.question_count,v.version_number,row_number() over(order by q.created_at desc,q.id desc) n
    from app_private.quizzes q join app_private.quiz_versions v on v.id=q.current_version_id
    where q.owner_id=caller and q.status='active' and (destination is null or q.collection_id=destination) and (cursor_time is null or (q.created_at,q.id)<(cursor_time,cursor_id))
    order by q.created_at desc,q.id desc limit page_size+1
   ) select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'collectionId',p.collection_id,'questionCount',p.question_count,'versionNumber',p.version_number,'createdAt',p.created_at,
    'lastAttempt',(select jsonb_build_object('mode',a.mode,'completedAt',a.completed_at,'correctCount',a.correct_count,'totalCount',a.total_count) from app_private.attempts a where a.quiz_id=p.id and a.owner_id=caller and a.status='completed' order by a.completed_at desc,a.id desc limit 1)) order by p.created_at desc,p.id desc) filter(where n<=page_size),'[]'::jsonb),
    case when max(n)>page_size then (select jsonb_build_object('createdAt',created_at,'id',id) from page where n=page_size) end into items,next_cursor from page p;
   return jsonb_build_object('data',items,'pageInfo',jsonb_build_object('nextCursor',next_cursor));
  end if;
  select * into item from app_private.quizzes where id=(input->>'id')::uuid and owner_id=caller and status='active';
  if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 else
  retry_key:=(input->>'key')::uuid;
  if retry_key is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  request_hash:=app_private.digest('request',input-'key');
  if op='create' then
   perform pg_advisory_xact_lock(hashtextextended('quiz-create:'||caller::text||retry_key::text,0));
   select * into item from app_private.quizzes where owner_id=caller and create_key=retry_key and status='active';
   if found then
    if item.create_hash<>request_hash then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;
    select outcome into saved from app_private.request_deduplication where owner_id=caller and operation='quiz-create' and resource_id=item.id and key=retry_key;
    return saved;
   end if;
   destination:=(input->>'collectionId')::uuid;
   perform app_private.lock_resources(array[destination]);
  else
   resource:=(input->>'id')::uuid;
   select collection_id into old_collection from app_private.quizzes where id=resource and owner_id=caller and status='active';
   if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
   destination:=case when op='patch' and input?'collectionId' then (input->>'collectionId')::uuid else old_collection end;
   perform app_private.lock_resources(array[old_collection,destination],resource);
   select * into item from app_private.quizzes where id=resource and owner_id=caller and status='active';
   if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
   saved:=app_private.replay('quiz-'||op,resource,retry_key,request_hash);
   if saved is not null then return saved;end if;
   if item.collection_id<>old_collection or jsonb_typeof(input->'expectedRevision') is distinct from 'number' or (input->>'expectedRevision')::numeric<>item.revision then raise exception using errcode='PT409',message='EDIT_CONFLICT';end if;
  end if;
  if destination is null or not exists(select 1 from app_private.collections where id=destination and owner_id=caller) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
  if op='create' or (op='patch' and input?'title') then
   if jsonb_typeof(input->'title') is distinct from 'string' or char_length(input->>'title') not between 1 and 160 or app_private.trim_unicode(input->>'title')='' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  end if;
  if op in ('create','version') then
   if jsonb_typeof(doc) is distinct from 'object' or doc->'schemaVersion' is distinct from '1'::jsonb or not app_private.valid_questions(doc->'questions',false) or exists(select 1 from jsonb_object_keys(doc) k where k<>all(array['schemaVersion','questions','title','topic','difficulty'])) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   if doc?'title' and (jsonb_typeof(doc->'title')<>'string' or char_length(doc->>'title') not between 1 and 160 or app_private.trim_unicode(doc->>'title')='') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   if doc?'topic' and (jsonb_typeof(doc->'topic')<>'string' or char_length(doc->>'topic') not between 1 and 200 or app_private.trim_unicode(doc->>'topic')='') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   if doc?'difficulty' and (jsonb_typeof(doc->'difficulty')<>'string' or doc->>'difficulty' not in ('easy','medium','hard','mixed')) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   if octet_length(app_private.canonical(app_private.content_payload(doc->'questions')))>2097152 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   content_hash:=app_private.digest('content',app_private.content_payload(doc->'questions'));
  end if;
  if op='patch' then
   if input?'topic' and input->'topic'<>'null'::jsonb and (jsonb_typeof(input->'topic')<>'string' or char_length(input->>'topic') not between 1 and 200 or app_private.trim_unicode(input->>'topic')='') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   if input?'difficulty' and input->'difficulty'<>'null'::jsonb and (jsonb_typeof(input->'difficulty')<>'string' or input->>'difficulty' not in ('easy','medium','hard','mixed')) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  end if;
  if not app_private.throttle('write') then return jsonb_build_object('error','RATE_LIMITED');end if;
  if op='create' then
   insert into app_private.quizzes(owner_id,collection_id,title,topic,difficulty,create_key,create_hash) values(caller,destination,input->>'title',doc->>'topic',doc->>'difficulty',retry_key,request_hash) returning * into item;
  elsif op='patch' then
   update app_private.quizzes set title=case when input?'title' then input->>'title' else title end,collection_id=destination,
    topic=case when input?'topic' then input->>'topic' else topic end,difficulty=case when input?'difficulty' then input->>'difficulty' else difficulty end,
    revision=revision+1,updated_at=now() where id=item.id returning * into item;
  else
   if (input->>'baseVersionId')::uuid is distinct from item.current_version_id then raise exception using errcode='PT409',message='EDIT_CONFLICT';end if;
  end if;
  if op in ('create','version') then
   select * into ver from app_private.quiz_versions where id=item.current_version_id;
   if op='create' or ver.content_hash<>content_hash then
    select jsonb_agg(q||jsonb_build_object('id',gen_random_uuid()) order by n) into questions from jsonb_array_elements(doc->'questions') with ordinality e(q,n);
    insert into app_private.quiz_versions(quiz_id,owner_id,version_number,schema_version,questions,question_count,content_hash) values(item.id,caller,coalesce(ver.version_number,0)+1,1,questions,jsonb_array_length(questions),content_hash) returning id into version_id;
    update app_private.quizzes set current_version_id=version_id,revision=revision+case when op='create' then 0 else 1 end,updated_at=now() where id=item.id returning * into item;
   end if;
  end if;
 end if;
 select * into ver from app_private.quiz_versions where id=item.current_version_id;
 result:=jsonb_build_object('id',item.id,'title',item.title,'topic',item.topic,'difficulty',item.difficulty,'collectionId',item.collection_id,'revision',item.revision,'versionId',ver.id,'versionNumber',ver.version_number,'questionCount',ver.question_count);
 if op='editor' then result:=result||jsonb_build_object('document',jsonb_build_object('schemaVersion',1,'questions',(select jsonb_agg(q-'id' order by n) from jsonb_array_elements(ver.questions) with ordinality e(q,n))));end if;
 if op='detail' then result:=result||jsonb_build_object('recentAttempts',coalesce((select jsonb_agg(a) from (select id,mode,completed_at as "completedAt",correct_count as "correctCount",total_count as "totalCount" from app_private.attempts where quiz_id=item.id and owner_id=caller and status='completed' order by completed_at desc,id desc limit 5) a),'[]'::jsonb));end if;
 result:=jsonb_build_object('data',result);
 if op in ('create','patch','version') then
  insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome,expires_at) values(caller,'quiz-'||op,item.id,retry_key,request_hash,result,case when op='create' then 'infinity'::timestamptz else now()+interval '24 hours' end);
  if op='create' then insert into app_private.activity_events(owner_id,event_name,operation_id,attributes,import_session_id) values(caller,'quiz_saved',item.id,'{"schemaVersion":1}',(input->>'importSessionId')::uuid);end if;
 end if;
 return result;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_quizzes(jsonb) owner to quizforge_learner;
revoke all on function public.quizforge_quizzes(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_quizzes(jsonb) to authenticated;
revoke create on schema public from quizforge_learner;
