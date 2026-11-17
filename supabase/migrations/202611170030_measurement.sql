grant execute on function app_private.trim_unicode(text) to quizforge_operator;
create index event_measurement on app_private.activity_events(event_name,occurred_at,owner_id,operation_id);
create index event_import_match on app_private.activity_events(owner_id,import_session_id,event_name,occurred_at) where import_session_id is not null;
create index cohort_registration on app_private.profiles(registered_at,user_id);
grant create on schema public to quizforge_operator;
create function public.quizforge_measurement(input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare start_date date:=(input->>'week')::date; cutoff timestamptz:=coalesce((input->>'asOf')::timestamptz,now()); first_at timestamptz; last_at timestamptz; result jsonb;
begin
 if input is null or jsonb_typeof(input)<>'object' or input-array['week','asOf']<>'{}'::jsonb or start_date is null or extract(isodow from start_date)<>1 or not isfinite(cutoff) or cutoff>now() then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 first_at:=start_date::timestamp at time zone 'Asia/Dhaka'; last_at:=(start_date+7)::timestamp at time zone 'Asia/Dhaka';
 if first_at<cutoff-interval '90 days' or first_at>=cutoff then raise exception using errcode='PT422',message='OUTSIDE_EVENT_RETENTION';end if;
 with cohort as (
  select p.user_id,p.registered_at,
   exists(select 1 from app_private.activity_events e where e.owner_id=p.user_id and e.event_name='quiz_saved' and e.occurred_at>=p.registered_at and e.occurred_at<p.registered_at+interval '7 days' and e.occurred_at<=cutoff) and
   exists(select 1 from app_private.activity_events e where e.owner_id=p.user_id and e.event_name='attempt_completed' and e.occurred_at>=p.registered_at and e.occurred_at<p.registered_at+interval '7 days' and e.occurred_at<=cutoff) activated,
   exists(select 1 from app_private.activity_events e where e.owner_id=p.user_id and e.event_name='attempt_completed' and e.occurred_at>=p.registered_at+interval '21 days' and e.occurred_at<p.registered_at+interval '28 days' and e.occurred_at<=cutoff) returned,
   (select count(distinct e.operation_id)>=2 from app_private.activity_events e where e.owner_id=p.user_id and e.event_name='attempt_completed' and e.occurred_at>=p.registered_at and e.occurred_at<p.registered_at+interval '14 days' and e.occurred_at<=cutoff) repeated
  from app_private.profiles p where p.status='active' and p.registered_at>=first_at and p.registered_at<least(last_at,cutoff)
 ), imports as (
  select e.owner_id,exists(select 1 from app_private.activity_events s where s.owner_id=e.owner_id and s.event_name='quiz_saved' and s.import_session_id=e.import_session_id and s.occurred_at>=e.occurred_at and s.occurred_at<=cutoff) saved
  from app_private.activity_events e where e.event_name='import_started' and e.occurred_at>=first_at and e.occurred_at<least(last_at,cutoff)
 ), starts as (
  select e.owner_id,e.operation_id,e.occurred_at,exists(select 1 from app_private.activity_events c where c.owner_id=e.owner_id and c.event_name='attempt_completed' and c.operation_id=e.operation_id and c.occurred_at>=e.occurred_at and c.occurred_at<=cutoff) completed
  from app_private.activity_events e where e.event_name='attempt_started' and e.occurred_at>=first_at and e.occurred_at<least(last_at,cutoff)
 ) select jsonb_build_object('week',start_date,'timezone','Asia/Dhaka','asOf',cutoff,'partialWeek',cutoff<last_at,
 'weeklyActiveCompleters',(select count(distinct owner_id) from app_private.activity_events where event_name='attempt_completed' and occurred_at>=first_at and occurred_at<least(last_at,cutoff)),
 'activation',jsonb_build_object('eligible',count(*) filter(where registered_at+interval '7 days'<=cutoff),'activated',count(*) filter(where registered_at+interval '7 days'<=cutoff and activated),'immature',count(*) filter(where registered_at+interval '7 days'>cutoff)),
 'week4Return',jsonb_build_object('eligible',count(*) filter(where activated and registered_at+interval '28 days'<=cutoff),'returned',count(*) filter(where activated and registered_at+interval '28 days'<=cutoff and returned)),
 'repeatPractice',jsonb_build_object('eligible',count(*) filter(where activated and registered_at+interval '14 days'<=cutoff),'repeated',count(*) filter(where activated and registered_at+interval '14 days'<=cutoff and repeated)),
 'importCompletion',jsonb_build_object('learners',(select count(distinct owner_id) from imports),'savedLearners',(select count(distinct owner_id) from imports where saved)),
 'attemptCompletion',jsonb_build_object('starts',(select count(*) from starts),'completed',(select count(*) from starts where completed),'stillOpen',(select count(*) from starts where not completed and occurred_at+interval '24 hours'>cutoff),'matureStarts',(select count(*) from starts where occurred_at+interval '24 hours'<=cutoff),'matureCompleted',(select count(*) from starts where occurred_at+interval '24 hours'<=cutoff and completed))) into result from cohort;
 return result;
exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_measurement(jsonb) owner to quizforge_operator;
revoke all on function public.quizforge_measurement(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_measurement(jsonb) to service_role;
revoke create on schema public from quizforge_operator;
