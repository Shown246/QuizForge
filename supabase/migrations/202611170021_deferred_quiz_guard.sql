-- Deferred triggers execute at transaction commit, after a SECURITY DEFINER RPC
-- has returned to authenticated. Use the restricted learner owner, never admin.
grant create on schema app_private to quizforge_learner;
alter function app_private.assert_current_version() security definer;
alter function app_private.assert_current_version() owner to quizforge_learner;
revoke create on schema app_private from quizforge_learner;
