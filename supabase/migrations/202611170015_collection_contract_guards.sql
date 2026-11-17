-- Keep the original transaction implementation behind a strict public envelope.
alter function public.quizforge_collections(jsonb) rename to collections_transaction;
alter function public.collections_transaction(jsonb) set schema app_private;
revoke all on function app_private.collections_transaction(jsonb) from public,anon,authenticated,service_role;
grant create on schema public to quizforge_learner;
create function public.quizforge_collections(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare allowed text[];
begin
 allowed:=case input->>'operation'
  when 'list' then array['operation','cursor','limit'] when 'detail' then array['operation','id']
  when 'create' then array['operation','key','name','description']
  when 'patch' then array['operation','key','id','name','description','expectedRevision']
  when 'delete' then array['operation','key','id','expectedRevision'] end;
 if jsonb_typeof(input) is distinct from 'object' or allowed is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if exists(select 1 from jsonb_object_keys(input) k where not(k=any(allowed))) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 return app_private.collections_transaction(input);
end $$;
alter function public.quizforge_collections(jsonb) owner to quizforge_learner;
revoke all on function public.quizforge_collections(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_collections(jsonb) to authenticated;

create function public.quizforge_collection_quizzes(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare caller uuid:=app_private.account_gate(); collection uuid:=(input->>'id')::uuid; cursor_time timestamptz; cursor_id uuid; result jsonb; next_cursor jsonb;
begin
 if not exists(select 1 from app_private.collections where id=collection and owner_id=caller) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
 if not app_private.throttle('read') then return jsonb_build_object('error','RATE_LIMITED');end if;
 if input?'cursor' then
  cursor_time:=(input->'cursor'->>'createdAt')::timestamptz; cursor_id:=(input->'cursor'->>'id')::uuid;
  if cursor_time is null or cursor_id is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 end if;
 with page as (
  select q.id,q.title,q.created_at,v.question_count,row_number() over(order by q.created_at desc,q.id desc) n
  from app_private.quizzes q join app_private.quiz_versions v on v.id=q.current_version_id and v.quiz_id=q.id and v.owner_id=caller
  where q.collection_id=collection and q.owner_id=caller and q.status='active' and (cursor_time is null or (q.created_at,q.id)<(cursor_time,cursor_id))
  order by q.created_at desc,q.id desc limit 21
 ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'questionCount',question_count) order by created_at desc,id desc) filter(where n<=20),'[]'::jsonb),
 case when max(n)>20 then (select jsonb_build_object('createdAt',created_at,'id',id) from page where n=20) end into result,next_cursor from page;
 return jsonb_build_object('data',result,'pageInfo',jsonb_build_object('nextCursor',next_cursor));
exception when invalid_text_representation or datetime_field_overflow then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_collection_quizzes(jsonb) owner to quizforge_learner;
revoke all on function public.quizforge_collection_quizzes(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_collection_quizzes(jsonb) to authenticated;
revoke create on schema public from quizforge_learner;
