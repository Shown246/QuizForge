create function app_private.trim_unicode(value text) returns text language sql immutable strict set search_path='' as $$
 select btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$$;
create function app_private.valid_questions(questions jsonb, internal_ids boolean default false) returns boolean language plpgsql immutable set search_path='' as $$
declare q jsonb; opt jsonb; option_count integer; answer numeric; ids uuid[]:='{}'; question_id uuid;
begin
 if questions is null or jsonb_typeof(questions)<>'array' then return false;end if;
 if jsonb_array_length(questions) not between 1 and 100 or octet_length(questions::text)>2097152 then return false;end if;
 for q in select value from jsonb_array_elements(questions) loop
  if jsonb_typeof(q)<>'object' or not(q ?& array['text','options','correctAnswerIndex']) then return false;end if;
  if exists(select 1 from jsonb_object_keys(q) k where k<>all(case when internal_ids then array['id','text','options','correctAnswerIndex','explanation'] else array['text','options','correctAnswerIndex','explanation'] end)) then return false;end if;
  if jsonb_typeof(q->'text')<>'string' or char_length(q->>'text') not between 1 and 10000 or app_private.trim_unicode(q->>'text')='' then return false;end if;
  if q?'explanation' and (jsonb_typeof(q->'explanation')<>'string' or char_length(q->>'explanation')>10000) then return false;end if;
  if jsonb_typeof(q->'options')<>'array' then return false;end if;
  option_count:=jsonb_array_length(q->'options');if option_count not between 2 and 6 then return false;end if;
  for opt in select value from jsonb_array_elements(q->'options') loop
   if jsonb_typeof(opt)<>'string' or char_length(opt#>>'{}') not between 1 and 2000 or app_private.trim_unicode(opt#>>'{}')='' then return false;end if;
  end loop;
  if (select count(distinct normalize(app_private.trim_unicode(value),NFC)) from jsonb_array_elements_text(q->'options'))<>option_count then return false;end if;
  if jsonb_typeof(q->'correctAnswerIndex')<>'number' then return false;end if;
  answer:=(q->>'correctAnswerIndex')::numeric;
  if answer<>trunc(answer) or answer<0 or answer>=option_count then return false;end if;
  if internal_ids then
   if not q?'id' or jsonb_typeof(q->'id')<>'string' then return false;end if;
   question_id:=(q->>'id')::uuid;if question_id=any(ids) then return false;end if;ids:=array_append(ids,question_id);
  end if;
 end loop;
 return true;
exception when others then return false;
end $$;
create function app_private.content_payload(questions jsonb) returns jsonb language sql immutable strict set search_path='' as $$
 select jsonb_build_object('schemaVersion',1,'questions',jsonb_agg((q-'id'-'explanation') || case when app_private.trim_unicode(coalesce(q->>'explanation',''))='' then '{}'::jsonb else jsonb_build_object('explanation',q->'explanation') end order by ord)) from jsonb_array_elements(questions) with ordinality as e(q,ord);
$$;
create table app_private.collections(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references app_private.profiles(user_id),
 name text not null check(char_length(name)<=120 and app_private.trim_unicode(name)<>''),
 description text check(char_length(description)<=2000), revision integer not null default 1 check(revision>0),
 create_key uuid not null,create_hash text not null check(create_hash~'^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(id,owner_id),unique(owner_id,create_key)
);
create table app_private.quizzes(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references app_private.profiles(user_id),collection_id uuid not null,
 title text not null check(char_length(title)<=160 and app_private.trim_unicode(title)<>''),topic text check(char_length(topic)<=200 and app_private.trim_unicode(topic)<>''),
 difficulty text check(difficulty in ('easy','medium','hard','mixed')),status text not null default 'active' check(status in ('active','deleting')),
 current_version_id uuid,revision integer not null default 1 check(revision>0),create_key uuid not null,create_hash text not null check(create_hash~'^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(id,owner_id),unique(owner_id,create_key),foreign key(collection_id,owner_id) references app_private.collections(id,owner_id) on delete restrict
);
create table app_private.quiz_versions(
 id uuid primary key default gen_random_uuid(),quiz_id uuid not null,owner_id uuid not null,
 version_number integer not null check(version_number>0),schema_version integer not null check(schema_version=1),
 questions jsonb not null check(app_private.valid_questions(questions,true)),question_count integer not null check(question_count=jsonb_array_length(questions)),
 content_hash text not null check(content_hash=app_private.digest('content',app_private.content_payload(questions))),
 created_at timestamptz not null default now(),unique(id,quiz_id,owner_id),unique(quiz_id,version_number),
 foreign key(quiz_id,owner_id) references app_private.quizzes(id,owner_id) on delete restrict
);
alter table app_private.quizzes add constraint own_current_version foreign key(current_version_id,id,owner_id) references app_private.quiz_versions(id,quiz_id,owner_id) deferrable initially deferred;
create function app_private.assert_current_version() returns trigger language plpgsql set search_path='' as $$
begin if exists(select 1 from app_private.quizzes where id=new.id and status='active' and current_version_id is null) then raise exception 'CURRENT_VERSION_REQUIRED';end if;return null;end $$;
create constraint trigger current_version_required after insert or update on app_private.quizzes deferrable initially deferred for each row execute function app_private.assert_current_version();
create function app_private.immutable_version() returns trigger language plpgsql set search_path='' as $$begin raise exception 'IMMUTABLE_VERSION';end $$;
create trigger immutable_version before update on app_private.quiz_versions for each row execute function app_private.immutable_version();
create index collection_list on app_private.collections(owner_id,updated_at desc,id);
create index quiz_list on app_private.quizzes(owner_id,collection_id,updated_at desc,id);
create index quiz_owner_list on app_private.quizzes(owner_id,updated_at desc,id);
grant select,insert,update,delete on app_private.collections,app_private.quizzes to quizforge_learner;
grant select,insert on app_private.quiz_versions to quizforge_learner;
alter table app_private.collections enable row level security;
alter table app_private.collections force row level security;
create policy own_collections on app_private.collections to quizforge_learner using(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid()));
alter table app_private.quizzes enable row level security;
alter table app_private.quizzes force row level security;
create policy own_quizzes on app_private.quizzes to quizforge_learner using(owner_id=auth.uid() and status='active' and exists(select 1 from app_private.profiles where user_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid()));
alter table app_private.quiz_versions enable row level security;
alter table app_private.quiz_versions force row level security;
create policy own_versions on app_private.quiz_versions to quizforge_learner using(owner_id=auth.uid() and exists(select 1 from app_private.quizzes where id=quiz_id and owner_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.quizzes where id=quiz_id and owner_id=auth.uid()));
grant execute on function app_private.trim_unicode(text),app_private.valid_questions(jsonb,boolean),app_private.content_payload(jsonb),app_private.assert_current_version(),app_private.immutable_version() to quizforge_learner;
-- Internal primitive, not an exposed RPC. IDs must be discovered then revalidated
-- by each feature function. Account -> collections (sorted) -> quiz -> attempt.
create function app_private.lock_resources(collection_ids uuid[],quiz uuid default null,attempt uuid default null) returns void language plpgsql set search_path='' as $$
begin
 perform app_private.account_gate();
 perform 1 from app_private.collections where id=any(collection_ids) order by id for update;
 if quiz is not null then perform 1 from app_private.quizzes where id=quiz for update;end if;
 -- Attempt locking is installed with attempt storage in the next migration.
 if attempt is not null then raise exception 'USE_ATTEMPT_LOCK_AFTER_QUIZ';end if;
end $$;
alter function app_private.lock_resources(uuid[],uuid,uuid) owner to quizforge_learner;
