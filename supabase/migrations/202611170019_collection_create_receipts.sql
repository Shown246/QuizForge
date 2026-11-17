create or replace function public.quizforge_collections(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare allowed text[]; caller uuid; retry_key uuid; hash text; saved jsonb; result jsonb;
begin
 allowed:=case input->>'operation'
  when 'list' then array['operation','cursor','limit'] when 'detail' then array['operation','id']
  when 'create' then array['operation','key','name','description']
  when 'patch' then array['operation','key','id','name','description','expectedRevision']
  when 'delete' then array['operation','key','id','expectedRevision'] end;
 if jsonb_typeof(input) is distinct from 'object' or allowed is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if exists(select 1 from jsonb_object_keys(input) k where not(k=any(allowed))) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if input->>'operation'='create' then
  caller:=app_private.account_gate(); retry_key:=(input->>'key')::uuid;
  if retry_key is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  hash:=app_private.digest('request',input-'key'); saved:=app_private.replay('collection-create',retry_key,retry_key,hash);
  if saved is not null then
   if not exists(select 1 from app_private.collections where id=(saved->'data'->>'id')::uuid and owner_id=caller) then raise exception using errcode='PT404',message='NOT_FOUND';end if;
   return saved;
  end if;
  result:=app_private.collections_transaction(input);
  if not result?'error' then insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome) values(caller,'collection-create',retry_key,retry_key,hash,result);end if;
  return result;
 end if;
 return app_private.collections_transaction(input);
exception when invalid_text_representation then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
