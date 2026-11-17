-- Ciphertext AAD binds each event and digest. Include the content-free event ID
-- in worker claims; the token/recipient remain encrypted.
create function public.quizforge_mail_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare claimed jsonb; result jsonb;
begin
 claimed:=public.quizforge_mail(jsonb_build_object('operation','claim'));
 select coalesce(jsonb_agg(job||jsonb_build_object('eventId',o.event_id)),'[]'::jsonb) into result
 from jsonb_array_elements(claimed) job join app_private.email_outbox o on o.id=(job->>'id')::uuid;
 return result;
end $$;
grant create on schema public to quizforge_operator;
alter function public.quizforge_mail_claim() owner to quizforge_operator;
revoke all on function public.quizforge_mail_claim() from public,anon,authenticated,service_role;
grant execute on function public.quizforge_mail_claim() to service_role;
grant execute on function public.quizforge_mail(jsonb) to quizforge_operator;
revoke create on schema public from quizforge_operator;
