alter table app_private.email_outbox add constraint complete_mail_lease check(
 (state='leased' and lease_token is not null and lease_until is not null and lease_until>created_at)
 or(state<>'leased' and lease_token is null and lease_until is null));
alter table app_private.email_outbox add constraint complete_encrypted_payload check(
 state not in ('pending','leased') or(ciphertext is not null and key_id is not null and nonce is not null and auth_tag is not null));
alter table app_private.maintenance_jobs add constraint complete_job_lease check(
 (state='leased' and lease_token is not null and lease_until is not null and lease_until>created_at)
 or(state<>'leased' and lease_token is null and lease_until is null));
alter table app_private.activity_events add constraint typed_event_mode check(
 not(attributes?'mode') or(attributes->'mode' is not null and jsonb_typeof(attributes->'mode')='string' and attributes->>'mode' in ('practice','exam')));
alter table app_private.activity_events add constraint typed_event_schema check(
 not(attributes?'schemaVersion') or attributes->'schemaVersion'='1'::jsonb);
create or replace function app_private.canonical(value jsonb) returns text language plpgsql immutable strict set search_path='' as $$
declare result text;number_value numeric;
begin
 case jsonb_typeof(value)
 when 'object' then
  if exists(select 1 from jsonb_object_keys(value) k where k !~ '^[ -~]*$') then raise exception 'CANONICAL_KEYS_MUST_BE_ASCII';end if;
  select '{'||coalesce(string_agg(to_jsonb(key)::text||':'||app_private.canonical(val),',' order by key collate "C"),'')||'}' into result from jsonb_each(value) as e(key,val);
 when 'array' then select '['||coalesce(string_agg(app_private.canonical(val),',' order by ord),'')||']' into result from jsonb_array_elements(value) with ordinality as e(val,ord);
 when 'number' then number_value:=value::text::numeric;if number_value<>trunc(number_value) or abs(number_value)>9007199254740991 then raise exception 'INVALID_CANONICAL_NUMBER';end if;result:=trunc(number_value)::text;
 else result:=value::text;
 end case;
 return result;
end $$;
create function app_private.completed_answers_present() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='completed' and exists(select 1 from app_private.attempt_answers where attempt_id=new.id and is_correct is null) then raise exception 'INCOMPLETE_RESULT_ANSWERS';end if;
 return new;
end $$;
create trigger complete_answers before insert or update on app_private.attempts for each row execute function app_private.completed_answers_present();
grant execute on function app_private.completed_answers_present() to quizforge_learner;
revoke all on function app_private.completed_answers_present() from public,anon,authenticated,service_role;
