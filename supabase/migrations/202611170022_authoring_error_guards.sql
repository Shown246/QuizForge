-- Content-free availability guard prevents a deleting resource's persistent
-- creation key from being reused, without weakening learner RLS.
create function app_private.quiz_create_unavailable(retry_key uuid) returns boolean
language sql security definer set search_path='' as $$
 select exists(select 1 from app_private.quizzes where owner_id=auth.uid() and create_key=retry_key and status<>'active');
$$;
revoke all on function app_private.quiz_create_unavailable(uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.quiz_create_unavailable(uuid) to quizforge_learner;
do $$declare definition text;begin
 select pg_get_functiondef('public.quizforge_quizzes(jsonb)'::regprocedure) into definition;
 definition:=replace(definition,'destination:=(input->>''collectionId'')::uuid;'||E'\n   perform',
 'if app_private.quiz_create_unavailable(retry_key) then raise exception using errcode=''PT404'',message=''NOT_FOUND'';end if;'||E'\n   destination:=(input->>''collectionId'')::uuid;'||E'\n   perform');
 definition:=replace(definition,'exception when invalid_text_representation',
 'exception when raise_exception then if sqlerrm=''INVALID_CANONICAL_NUMBER'' then raise exception using errcode=''PT422'',message=''INVALID_CONTENT'';else raise;end if; when invalid_text_representation');
 execute definition;
end $$;
