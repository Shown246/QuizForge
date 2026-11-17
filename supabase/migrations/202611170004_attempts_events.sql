create table app_private.attempts(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,quiz_id uuid not null,quiz_version_id uuid not null,
 mode text not null check(mode in ('practice','exam')),status text not null default 'in_progress' check(status in ('in_progress','completed','expired')),
 start_key uuid not null,start_hash text not null check(start_hash~'^[0-9a-f]{64}$'),title_snapshot text not null check(char_length(title_snapshot) between 1 and 160),
 started_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '24 hours',completed_at timestamptz,
 submission_hash text check(submission_hash~'^[0-9a-f]{64}$'),correct_count integer,incorrect_count integer,unanswered_count integer,total_count integer,
 scoring_version integer not null default 1 check(scoring_version=1),unique(id,owner_id),unique(owner_id,start_key),
 foreign key(quiz_version_id,quiz_id,owner_id) references app_private.quiz_versions(id,quiz_id,owner_id),
 check(expires_at>started_at),
 check((status='completed' and completed_at is not null and completed_at>=started_at and submission_hash is not null and correct_count is not null and incorrect_count is not null and unanswered_count is not null and total_count is not null and least(correct_count,incorrect_count,unanswered_count)>=0 and correct_count+incorrect_count+unanswered_count=total_count)
 or(status<>'completed' and completed_at is null and submission_hash is null and correct_count is null and incorrect_count is null and unanswered_count is null and total_count is null))
);
create table app_private.attempt_answers(
 attempt_id uuid not null,owner_id uuid not null,question_id uuid not null,selected_option_index integer,checked_at timestamptz,is_correct boolean,
 primary key(attempt_id,question_id),foreign key(attempt_id,owner_id) references app_private.attempts(id,owner_id),
 check(selected_option_index is null or selected_option_index between 0 and 5),check(checked_at is null or(selected_option_index is not null and is_correct is not null))
);
create function app_private.guard_answer() returns trigger language plpgsql set search_path='' as $$
declare a app_private.attempts; q jsonb;
begin
 select * into strict a from app_private.attempts where id=new.attempt_id and owner_id=new.owner_id for update;
 if a.status<>'in_progress' then raise exception 'ATTEMPT_UNAVAILABLE';end if;
 if tg_op='UPDATE' and old.checked_at is not null and new is distinct from old then raise exception 'ANSWER_LOCKED';end if;
 select question into q from app_private.quiz_versions v cross join lateral jsonb_array_elements(v.questions) question where v.id=a.quiz_version_id and question->>'id'=new.question_id::text;
 if q is null or(new.selected_option_index is not null and new.selected_option_index>=jsonb_array_length(q->'options')) then raise exception 'INVALID_ANSWER';end if;
 if new.checked_at is not null and (a.mode<>'practice' or new.is_correct is distinct from (new.selected_option_index=(q->>'correctAnswerIndex')::integer)) then raise exception 'INVALID_CHECK';end if;
 if new.is_correct is not null and new.is_correct is distinct from coalesce(new.selected_option_index=(q->>'correctAnswerIndex')::integer,false) then raise exception 'INVALID_CORRECTNESS';end if;
 return new;
end $$;
create trigger guard_answer before insert or update on app_private.attempt_answers for each row execute function app_private.guard_answer();
create function app_private.guard_attempt() returns trigger language plpgsql set search_path='' as $$
declare count_questions integer;
begin
 if tg_op='UPDATE' and (old.status='completed' or row(new.owner_id,new.quiz_id,new.quiz_version_id,new.mode,new.start_key,new.start_hash,new.title_snapshot,new.started_at,new.expires_at,new.scoring_version) is distinct from row(old.owner_id,old.quiz_id,old.quiz_version_id,old.mode,old.start_key,old.start_hash,old.title_snapshot,old.started_at,old.expires_at,old.scoring_version)) then raise exception 'IMMUTABLE_ATTEMPT';end if;
 if new.status='completed' then
  select question_count into count_questions from app_private.quiz_versions where id=new.quiz_version_id;
  if new.total_count<>count_questions or (select count(*) from app_private.attempt_answers where attempt_id=new.id)<>count_questions then raise exception 'INVALID_RESULT_COUNTS';end if;
  if (select count(*) from app_private.attempt_answers where attempt_id=new.id and selected_option_index is null)<>new.unanswered_count or (select count(*) from app_private.attempt_answers where attempt_id=new.id and is_correct)<>new.correct_count then raise exception 'INVALID_RESULT_COUNTS';end if;
 end if;
 return new;
end $$;
create trigger guard_attempt before insert or update on app_private.attempts for each row execute function app_private.guard_attempt();
create table app_private.activity_events(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references app_private.profiles(user_id),
 event_name text not null check(event_name in ('import_started','quiz_saved','attempt_started','attempt_completed')),
 operation_id uuid not null,occurred_at timestamptz not null default now(),attributes jsonb not null default '{}',unique(owner_id,event_name,operation_id),
 check(jsonb_typeof(attributes)='object' and attributes - array['mode','schemaVersion'] = '{}'::jsonb),
 check(not(attributes?'mode') or attributes->>'mode' in ('practice','exam')),
 check(not(attributes?'schemaVersion') or attributes->'schemaVersion'='1'::jsonb)
);
create index recent_completed on app_private.attempts(owner_id,completed_at desc,id) where status='completed';
create index quiz_history on app_private.attempts(owner_id,quiz_id,completed_at desc,id) where status='completed';
create index attempt_expiry on app_private.attempts(expires_at,id) where status<>'completed';
create index event_retention on app_private.activity_events(occurred_at);
create index owner_events on app_private.activity_events(owner_id,occurred_at);
grant select,insert,update on app_private.attempts,app_private.attempt_answers to quizforge_learner;
grant select,insert on app_private.activity_events to quizforge_learner;
alter table app_private.attempts enable row level security;
alter table app_private.attempts force row level security;
create policy own_attempts on app_private.attempts to quizforge_learner using(owner_id=auth.uid() and exists(select 1 from app_private.quizzes where id=quiz_id and owner_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.quizzes where id=quiz_id and owner_id=auth.uid()));
alter table app_private.attempt_answers enable row level security;
alter table app_private.attempt_answers force row level security;
create policy own_answers on app_private.attempt_answers to quizforge_learner using(owner_id=auth.uid() and exists(select 1 from app_private.attempts where id=attempt_id and owner_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.attempts where id=attempt_id and owner_id=auth.uid()));
alter table app_private.activity_events enable row level security;
alter table app_private.activity_events force row level security;
create policy own_events on app_private.activity_events to quizforge_learner using(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid()));
grant execute on function app_private.guard_answer(),app_private.guard_attempt() to quizforge_learner;
create or replace function app_private.lock_resources(collection_ids uuid[],quiz uuid default null,attempt uuid default null) returns void language plpgsql set search_path='' as $$
begin
 perform app_private.account_gate();
 perform 1 from app_private.collections where id=any(collection_ids) order by id for update;
 if quiz is not null then perform 1 from app_private.quizzes where id=quiz for update;end if;
 if attempt is not null then perform 1 from app_private.attempts where id=attempt and quiz_id=quiz for update;end if;
end $$;
