-- Operator-applied only after configuring Vault and a stable HTTPS deployment.
-- Do not apply to the temporary local tunnel; use npm run mail:worker locally.
-- Vault secrets required: quizforge_app_origin, quizforge_email_worker_secret.
-- Enable Supabase Cron and pg_net through the dashboard before applying.
select cron.schedule('quizforge-email-worker','* * * * *',$job$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='quizforge_app_origin') || '/api/internal/jobs/email',
  headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='quizforge_email_worker_secret')),
  body := '{}'::jsonb, timeout_milliseconds := 28000
 ) where exists (
  select 1 from app_private.email_outbox where
   (state='pending' and next_attempt_at<=now()) or (state='leased' and lease_until<=now())
 );
$job$);
-- Disable before maintenance/restore: select cron.unschedule('quizforge-email-worker');
