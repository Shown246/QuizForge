alter table app_private.email_outbox add column last_send_at timestamptz;
create table app_private.email_send_reservations (
 id uuid primary key default gen_random_uuid(), job_id uuid not null,
 reserved_at timestamptz not null default now()
);
create index mail_budget_window on app_private.email_send_reservations(reserved_at);
alter table app_private.email_send_reservations enable row level security;
alter table app_private.email_send_reservations force row level security;
grant select,insert,delete on app_private.email_send_reservations to quizforge_operator;
create policy operator_only on app_private.email_send_reservations to quizforge_operator using(true) with check(true);

-- Trusted read exception returns eligibility only, never Auth rows or tokens.
create function app_private.email_eligibility(subject uuid, action_name text, token_hash text, queued_at timestamptz) returns text
language plpgsql security definer set search_path='' as $$
declare person auth.users; deleting boolean;
begin
 select * into person from auth.users where id=subject;
 if not found then return 'wait';end if;
 select status='deleting' into deleting from app_private.profiles where user_id=subject;
 if coalesce(deleting,false) then return 'cancel';end if;
 if action_name in ('signup','resend') and person.email_confirmed_at is not null then return 'cancel';end if;
 if (action_name in ('signup','resend') and person.confirmation_token=token_hash) or
    (action_name='recovery' and person.recovery_token=token_hash) then return 'ready';end if;
 -- The hook can precede an uncommitted Auth insert/update. Allow visibility lag.
 if now()<queued_at+interval '2 minutes' then return 'wait';end if;
 return 'cancel';
end $$;
revoke all on function app_private.email_eligibility(uuid,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function app_private.email_eligibility(uuid,text,text,timestamptz) to quizforge_operator;
grant create on schema public to quizforge_operator;
create function public.quizforge_mail(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op text:=input->>'operation'; item app_private.email_outbox; result jsonb; budget integer; eligibility text;
begin
 if op='enqueue' then
  if length(input->>'eventId') not between 1 and 256 or (input->>'digest')!~'^[a-f0-9]{64}$' or input->>'action' not in ('signup','resend','recovery') or
   input->>'subjectId' is null or input->>'ciphertext' is null or input->>'keyId' is null or input->>'nonce' is null or input->>'tag' is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  perform pg_advisory_xact_lock(hashtextextended('mail-enqueue',0));
  select * into item from app_private.email_outbox where event_id=input->>'eventId';
  if found then
   if item.payload_digest<>input->>'digest' then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;
   return jsonb_build_object('id',item.id);
  end if;
  if (select count(*) from app_private.email_outbox where state in ('pending','leased'))>=400 then return jsonb_build_object('error','BACKLOG_FULL');end if;
  if (input->>'expiresAt')::timestamptz not between now()+interval '5 minutes' and now()+interval '65 minutes' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if length(input->>'ciphertext')>131072 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  insert into app_private.email_outbox(event_id,payload_digest,action,subject_id,ciphertext,key_id,nonce,auth_tag,expires_at)
   values(input->>'eventId',input->>'digest',input->>'action',(input->>'subjectId')::uuid,decode(input->>'ciphertext','hex'),input->>'keyId',decode(input->>'nonce','hex'),decode(input->>'tag','hex'),(input->>'expiresAt')::timestamptz) returning * into item;
  return jsonb_build_object('id',item.id);
 elsif op='claim' then
  update app_private.email_outbox set state='expired',ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now()
   where state in ('pending','leased') and expires_at<=now()+interval '5 minutes';
  update app_private.email_outbox set state='failed',ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now()
   where state='leased' and lease_until<=now() and attempts>=3;
  with due as (select id from app_private.email_outbox where expires_at>now()+interval '5 minutes' and attempts<3 and
    ((state='pending' and next_attempt_at<=now()) or (state='leased' and lease_until<=now())) order by next_attempt_at,id for update skip locked limit 2),
  claimed as (update app_private.email_outbox o set state='leased',lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now() from due where o.id=due.id returning o.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'subjectId',subject_id,'action',action,'digest',payload_digest,'ciphertext',encode(ciphertext,'hex'),'keyId',key_id,'nonce',encode(nonce,'hex'),'tag',encode(auth_tag,'hex'),'lease',lease_token,'createdAt',created_at,'expiresAt',expires_at)),'[]') into result from claimed;
  delete from app_private.email_outbox where state not in ('pending','leased') and created_at<now()-interval '7 days';
  delete from app_private.email_send_reservations where reserved_at<now()-interval '24 hours';
  return result;
 elsif op in ('prepare','finish') then
  select * into item from app_private.email_outbox where id=(input->>'id')::uuid and state='leased' and lease_token=(input->>'lease')::uuid and lease_until>now() for update;
  if not found then return jsonb_build_object('state','stale');end if;
  if op='prepare' then
   if item.expires_at<=now()+interval '5 minutes' then eligibility:='expire';
   else eligibility:=app_private.email_eligibility(item.subject_id,item.action,input->>'tokenHash',item.created_at);end if;
   if eligibility in ('cancel','expire') then
    update app_private.email_outbox set state=case when eligibility='expire' then 'expired' else 'cancelled' end,ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now() where id=item.id;
    return jsonb_build_object('state','cancelled');
   end if;
   if eligibility='wait' then
    update app_private.email_outbox set state='pending',lease_token=null,lease_until=null,next_attempt_at=now()+interval '1 minute',updated_at=now() where id=item.id;
    return jsonb_build_object('state','waiting');
   end if;
   perform pg_advisory_xact_lock(hashtextextended('mail-send-budget',0));
   select count(*) into budget from app_private.email_send_reservations where reserved_at>now()-interval '24 hours';
   if budget>=400 then
    update app_private.email_outbox set state='pending',lease_token=null,lease_until=null,next_attempt_at=now()+interval '5 minutes',updated_at=now() where id=item.id;
    return jsonb_build_object('state','budget_limited');
   end if;
   if item.last_send_at is not null and item.last_send_at>=item.updated_at then return jsonb_build_object('state','stale');end if;
   insert into app_private.email_send_reservations(job_id) values(item.id);
   update app_private.email_outbox set attempts=attempts+1,last_send_at=clock_timestamp() where id=item.id;
   return jsonb_build_object('state','ready','budgetWarning',budget>=299);
  end if;
  if input->>'outcome' not in ('sent','retry','failed') or item.last_send_at is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if input->>'outcome'='retry' and item.attempts<3 and item.expires_at>now()+interval '6 minutes' then
   update app_private.email_outbox set state='pending',lease_token=null,lease_until=null,next_attempt_at=now()+case item.attempts when 1 then interval '1 minute' else interval '5 minutes' end,updated_at=now() where id=item.id;
   return jsonb_build_object('state','pending');
  end if;
  update app_private.email_outbox set state=case when input->>'outcome'='sent' then 'sent' else 'failed' end,ciphertext=null,key_id=null,nonce=null,auth_tag=null,lease_token=null,lease_until=null,updated_at=now() where id=item.id;
  return jsonb_build_object('state',case when input->>'outcome'='sent' then 'sent' else 'failed' end);
 else raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
end $$;
alter function public.quizforge_mail(jsonb) owner to quizforge_operator;
revoke all on function public.quizforge_mail(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_mail(jsonb) to service_role;
revoke create on schema public from quizforge_operator;
