-- Summaries expose the pinned version label without loading question JSON.
create or replace function app_private.attempt_summary(a app_private.attempts) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',a.id,'quizId',a.quiz_id,'versionId',a.quiz_version_id,
 'versionNumber',(select v.version_number from app_private.quiz_versions v where v.id=a.quiz_version_id),
 'title',a.title_snapshot,'mode',a.mode,'status',a.status,'startedAt',a.started_at,
 'expiresAt',a.expires_at,'completedAt',a.completed_at,'correctCount',a.correct_count,
 'incorrectCount',a.incorrect_count,'unansweredCount',a.unanswered_count,
 'totalCount',a.total_count,'scoringVersion',a.scoring_version);
$$;
