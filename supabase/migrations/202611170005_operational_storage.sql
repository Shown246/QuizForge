create table app_private.email_outbox(
 id uuid primary key default gen_random_uuid(),event_id text not null unique,payload_digest text not null check(payload_digest~'^[0-9a-f]{64}$'),
 action text not null check(action in ('signup','resend','recovery')),subject_id uuid not null,
 ciphertext bytea,key_id text,nonce bytea,auth_tag bytea,
 state text not null default 'pending' check(state in ('pending','leased','sent','expired','cancelled','failed')),
 attempts integer not null default 0 check(attempts between 0 and 3),next_attempt_at timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,expires_at timestamptz not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(expires_at>created_at),check((state='leased')=(lease_token is not null and lease_until is not null)),
 check((state in ('pending','leased') and ciphertext is not null and key_id is not null and octet_length(nonce)=12 and octet_length(auth_tag)=16) or(state not in ('pending','leased') and ciphertext is null and key_id is null and nonce is null and auth_tag is null))
);
-- No identity FK: enqueue must commit independently of the Auth transaction.
create index mail_due on app_private.email_outbox(next_attempt_at,id) where state in ('pending','leased');
create index mail_retention on app_private.email_outbox(created_at);
create table app_private.deletion_ledger(
 id uuid primary key default gen_random_uuid(),subject_id uuid not null,kind text not null check(kind in ('account','quiz')),owner_id uuid not null,
 request_key uuid not null,payload_hash text not null check(payload_hash~'^[0-9a-f]{64}$'),deleted_at timestamptz not null default now(),journal_receipt text,journal_confirmed_at timestamptz,
 unique(owner_id,kind,subject_id,request_key),check((journal_receipt is null)=(journal_confirmed_at is null))
);
create table app_private.maintenance_jobs(
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('account_purge','quiz_purge','retention')),
 subject_id uuid not null,deletion_id uuid references app_private.deletion_ledger(id),state text not null default 'pending' check(state in ('pending','leased','complete','failed')),
 step integer not null default 0 check(step>=0),attempts integer not null default 0 check(attempts>=0),next_attempt_at timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(kind,subject_id),check((state='leased')=(lease_token is not null and lease_until is not null)),check(kind='retention' or deletion_id is not null)
);
create index maintenance_due on app_private.maintenance_jobs(next_attempt_at,id) where state in ('pending','leased');
create table app_private.operational_status(
 name text primary key check(name in ('email_worker','maintenance_worker','backup','capacity')),
 last_success_at timestamptz,last_failure_at timestamptz,failure_count integer not null default 0 check(failure_count>=0),
 receipt_digest text check(receipt_digest~'^[0-9a-f]{64}$'),updated_at timestamptz not null default now()
);
do $$declare table_name text;begin
 foreach table_name in array array['email_outbox','deletion_ledger','maintenance_jobs','operational_status'] loop
 execute format('alter table app_private.%I enable row level security',table_name);
 execute format('alter table app_private.%I force row level security',table_name);
 execute format('grant select,insert,update,delete on app_private.%I to quizforge_operator',table_name);
 execute format('create policy operator_only on app_private.%I to quizforge_operator using(true) with check(true)',table_name);
 end loop;
end $$;
-- No exposed operational functions yet. M1/M4 workers receive operation-specific
-- RPCs; service_role is not a member of the operator or learner role.
revoke create on schema app_private, public from quizforge_learner;
revoke all on all tables in schema app_private from public,anon,authenticated;
revoke all on all functions in schema app_private from public,anon,authenticated;
