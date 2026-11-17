create function app_private.canonical(value jsonb) returns text language plpgsql immutable strict set search_path='' as $$
declare result text;
begin
 case jsonb_typeof(value)
 when 'object' then select '{'||coalesce(string_agg(to_jsonb(key)::text||':'||app_private.canonical(val),',' order by key collate "C"),'')||'}' into result from jsonb_each(value) as e(key,val);
 when 'array' then select '['||coalesce(string_agg(app_private.canonical(val),',' order by ord),'')||']' into result from jsonb_array_elements(value) with ordinality as e(val,ord);
 when 'number' then if value::text !~ '^-?[0-9]+$' or abs(value::text::numeric)>9007199254740991 then raise exception 'INVALID_CANONICAL_NUMBER';end if;result:=(value::text::numeric)::text;
 else result:=value::text;
 end case;
 return result;
end $$;
create function app_private.digest(kind text,value jsonb) returns text language sql immutable strict set search_path='' as $$
 select encode(extensions.digest(convert_to('quizforge:'||kind||E':v1\n'||app_private.canonical(value),'UTF8'),'sha256'),'hex');
$$;
create table app_private.request_deduplication(
 owner_id uuid not null references app_private.profiles(user_id), operation text not null,
 resource_id uuid not null, key uuid not null, payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
 outcome jsonb not null, expires_at timestamptz not null default now()+interval '24 hours',
 primary key(owner_id,operation,resource_id,key)
);
create index dedup_expiry on app_private.request_deduplication(expires_at);
create table app_private.rate_limit_buckets(
 subject uuid not null references app_private.profiles(user_id),action text not null,
 window_start timestamptz not null,hits integer not null check(hits>0),expires_at timestamptz not null,
 primary key(subject,action,window_start)
);
create index rate_expiry on app_private.rate_limit_buckets(expires_at);
create function app_private.throttle(action_name text) returns boolean language plpgsql set search_path='' as $$
declare caller uuid:=app_private.account_gate(); limit_count integer; hit_count integer;
begin
 limit_count:=case action_name when 'write' then 20 when 'start' then 10 when 'check' then 120 when 'submit' then 20 when 'read' then 300 else null end;
 if limit_count is null then raise exception 'UNKNOWN_ACTION'; end if;
 insert into app_private.rate_limit_buckets(subject,action,window_start,hits,expires_at)
 values(caller,action_name,date_trunc('minute',now()),1,now()+interval '48 hours')
 on conflict(subject,action,window_start) do update set hits=app_private.rate_limit_buckets.hits+1
 returning hits into hit_count;
 return hit_count<=limit_count;
end $$;
alter function app_private.throttle(text) owner to quizforge_learner;
-- The caller must return a throttled outcome (not raise and roll back the bucket).
create function app_private.replay(operation_name text,resource uuid,retry_key uuid,hash text) returns jsonb language plpgsql set search_path='' as $$
declare caller uuid:=app_private.account_gate(); saved app_private.request_deduplication;
begin
 perform pg_advisory_xact_lock(hashtextextended(caller::text||operation_name||resource::text||retry_key::text,0));
 select * into saved from app_private.request_deduplication where owner_id=caller and operation=operation_name and resource_id=resource and key=retry_key and expires_at>now();
 if found then if saved.payload_hash<>hash then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;return saved.outcome;end if;
 return null;
end $$;
alter function app_private.replay(text,uuid,uuid,text) owner to quizforge_learner;
-- Feature RPCs must authorize current ownership/availability before calling replay,
-- then check mutable revisions only for a new operation; hold locks until commit.
grant select,insert,update,delete on app_private.request_deduplication,app_private.rate_limit_buckets to quizforge_learner;
alter table app_private.request_deduplication enable row level security;
alter table app_private.request_deduplication force row level security;
create policy own_dedup on app_private.request_deduplication to quizforge_learner using(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid())) with check(owner_id=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid()));
alter table app_private.rate_limit_buckets enable row level security;
alter table app_private.rate_limit_buckets force row level security;
create policy own_buckets on app_private.rate_limit_buckets to quizforge_learner using(subject=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid())) with check(subject=auth.uid() and exists(select 1 from app_private.profiles where user_id=auth.uid()));
grant execute on all functions in schema app_private to quizforge_learner;
revoke execute on function app_private.sync_auth_profile(),app_private.lock_account_deletion(uuid) from quizforge_learner;
