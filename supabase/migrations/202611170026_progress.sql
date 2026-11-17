-- One statement per projection keeps related values in a single MVCC snapshot.
grant create on schema public to quizforge_learner;
create function public.quizforge_progress(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare caller uuid:=app_private.account_gate(); op text:=input->>'operation'; result jsonb; page_size integer:=20; cid uuid; aid uuid; stamp timestamptz;
begin
 if input is null or jsonb_typeof(input)<>'object' or octet_length(input::text)>4096 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if not app_private.throttle('read') then return jsonb_build_object('error','RATE_LIMITED');end if;
 if op='summary' then
  if input-array['operation']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  with eligible as (select a.* from app_private.attempts a join app_private.quizzes q on q.id=a.quiz_id and q.owner_id=a.owner_id where a.owner_id=caller and a.status='completed' and q.status='active')
  select jsonb_build_object('data',jsonb_build_object(
   'quizCount',(select count(*) from app_private.quizzes where owner_id=caller and status='active'),
   'collectionCount',(select count(*) from app_private.collections where owner_id=caller),
   'completedAttempts',count(*),'averageScore',avg(100.0*correct_count/nullif(total_count,0)))) into result from eligible;
 elsif op='recent' then
  if input-array['operation','limit','cursor']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if input?'limit' then
   if jsonb_typeof(input->'limit')<>'number' or (input->>'limit')::numeric<>trunc((input->>'limit')::numeric) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   page_size:=(input->>'limit')::integer;
  end if;
  if page_size not between 1 and 100 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if input?'cursor' then
   if jsonb_typeof(input->'cursor')<>'object' or not (input->'cursor' ?& array['completedAt','id']) or (input->'cursor')-array['completedAt','id']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   stamp:=(input->'cursor'->>'completedAt')::timestamptz; aid:=(input->'cursor'->>'id')::uuid;
   if stamp is null or aid is null or not isfinite(stamp) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  end if;
  with eligible as (
   select a.* from app_private.attempts a join app_private.quizzes q on q.id=a.quiz_id and q.owner_id=a.owner_id
   where a.owner_id=caller and a.status='completed' and q.status='active' and (stamp is null or (a.completed_at,a.id)<(stamp,aid)) order by a.completed_at desc,a.id desc limit page_size+1
  ), page as (select * from eligible order by completed_at desc,id desc limit page_size)
  select jsonb_build_object('data',coalesce((select jsonb_agg(app_private.attempt_summary(p::app_private.attempts) order by p.completed_at desc,p.id desc) from page p),'[]'::jsonb),
   'pageInfo',jsonb_build_object('nextCursor',case when (select count(*) from eligible)>page_size then
    (select jsonb_build_object('completedAt',completed_at,'id',id) from page order by completed_at,id limit 1) else null end)) into result;
 elsif op='coverage' then
  if input-array['operation','collectionId']<>'{}'::jsonb then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  cid:=(input->>'collectionId')::uuid;
  if cid is null or not exists(select 1 from app_private.collections where id=cid and owner_id=caller) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
  with counts as (
   select c.id,c.name,count(q.id) quizzes,count(q.id) filter(where exists(select 1 from app_private.attempts a where a.quiz_id=q.id and a.owner_id=caller and a.status='completed')) attempted
   from app_private.collections c left join app_private.quizzes q on q.collection_id=c.id and q.owner_id=caller and q.status='active'
   where c.owner_id=caller and c.id=cid group by c.id,c.name
  ) select jsonb_build_object('data',coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'quizCount',quizzes,'attemptedCount',attempted,'coverage',100.0*attempted/nullif(quizzes,0)) order by name,id),'[]'::jsonb)) into result from counts;
 else raise exception using errcode='PT422',message='INVALID_CONTENT';
 end if;
 return result;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_progress(jsonb) owner to quizforge_learner;
revoke all on function public.quizforge_progress(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_progress(jsonb) to authenticated;
revoke create on schema public from quizforge_learner;
