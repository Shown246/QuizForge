grant create on schema public to quizforge_learner;
-- Shared membership guard counts deleting rows as well as active rows, without
-- exposing their metadata through learner RLS.
create function app_private.collection_membership(collection uuid, owner uuid) returns text
language sql security definer set search_path='' as $$
 select case when count(*)=0 then 'empty' when bool_and(status='deleting') then 'pending' else 'occupied' end
 from app_private.quizzes where collection_id=collection and owner_id=owner;
$$;
revoke all on function app_private.collection_membership(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.collection_membership(uuid,uuid) to quizforge_learner;

create function public.quizforge_collections(input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 caller uuid:=app_private.account_gate(); op text:=input->>'operation';
 item app_private.collections; retry_key uuid; resource uuid; hash text; saved jsonb;
 result jsonb; items jsonb; next_cursor jsonb; page_size integer; cursor_time timestamptz; cursor_id uuid;
 membership text;
begin
 if input is null or jsonb_typeof(input)<>'object' or op is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op not in ('list','detail','create','patch','delete') then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op in ('list','detail') then
  if not app_private.throttle('read') then return jsonb_build_object('error','RATE_LIMITED');end if;
  if op='detail' then
   select * into item from app_private.collections where id=(input->>'id')::uuid and owner_id=caller;
   if not found then raise exception using errcode='PT404',message='NOT_FOUND';end if;
   return jsonb_build_object('data',jsonb_build_object('id',item.id,'name',item.name,'description',item.description,'revision',item.revision,'createdAt',item.created_at,'quizCount',(select count(*) from app_private.quizzes where collection_id=item.id and owner_id=caller and status='active')));
  end if;
  page_size:=coalesce((input->>'limit')::integer,20);
  if page_size not between 1 and 50 then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  if input?'cursor' then
   if jsonb_typeof(input->'cursor')<>'object' then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
   cursor_time:=(input->'cursor'->>'createdAt')::timestamptz; cursor_id:=(input->'cursor'->>'id')::uuid;
   if cursor_time is null or cursor_id is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
  end if;
  with page as (
   select c.*,row_number() over(order by c.created_at desc,c.id desc) as n
   from app_private.collections c where owner_id=caller and (cursor_time is null or (c.created_at,c.id)<(cursor_time,cursor_id))
   order by c.created_at desc,c.id desc limit page_size+1
  ) select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'revision',p.revision,'createdAt',p.created_at,'quizCount',(select count(*) from app_private.quizzes where collection_id=p.id and owner_id=caller and status='active')) order by p.created_at desc,p.id desc) filter(where n<=page_size),'[]'::jsonb),
   case when max(n)>page_size then (select jsonb_build_object('createdAt',created_at,'id',id) from page where n=page_size) end
  into items,next_cursor from page p;
  return jsonb_build_object('data',items,'pageInfo',jsonb_build_object('nextCursor',next_cursor));
 end if;
 retry_key:=(input->>'key')::uuid;
 if retry_key is null then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 if op in ('create','patch') then
  if jsonb_typeof(input->'name') is distinct from 'string' or char_length(input->>'name') not between 1 and 120 or app_private.trim_unicode(input->>'name')='' or
   (input?'description' and input->'description'<>'null'::jsonb and (jsonb_typeof(input->'description')<>'string' or char_length(input->>'description')>2000)) then raise exception using errcode='PT422',message='INVALID_CONTENT';end if;
 end if;
 hash:=app_private.digest('request',input-'key');
 if op='create' then
  perform pg_advisory_xact_lock(hashtextextended('collection-create:'||caller::text||retry_key::text,0));
  select * into item from app_private.collections where owner_id=caller and create_key=retry_key;
  if found then
   if item.create_hash<>hash then raise exception using errcode='PT409',message='IDEMPOTENCY_CONFLICT';end if;
  else
   if not app_private.throttle('write') then return jsonb_build_object('error','RATE_LIMITED');end if;
   insert into app_private.collections(owner_id,name,description,create_key,create_hash) values(caller,input->>'name',input->>'description',retry_key,hash) returning * into item;
  end if;
 else
  resource:=(input->>'id')::uuid;
  select * into item from app_private.collections where id=resource and owner_id=caller for update;
  if not found then
   -- A deleted resource only replays an owned deletion receipt, never a foreign ID.
   if op='delete' then
    saved:=app_private.replay('collection-delete',resource,retry_key,hash);
    if saved is not null then return saved;end if;
   end if;
   raise exception using errcode='PT404',message='NOT_FOUND';
  end if;
  saved:=app_private.replay('collection-'||op,resource,retry_key,hash);
  if saved is not null then return saved;end if;
  if jsonb_typeof(input->'expectedRevision') is distinct from 'number' or (input->>'expectedRevision')::numeric<>item.revision then raise exception using errcode='PT409',message='EDIT_CONFLICT';end if;
  if not app_private.throttle('write') then return jsonb_build_object('error','RATE_LIMITED');end if;
  if op='delete' then
   membership:=app_private.collection_membership(resource,caller);
   if membership<>'empty' then return jsonb_build_object('error',case membership when 'pending' then 'DELETION_PENDING' else 'COLLECTION_NOT_EMPTY' end);end if;
   delete from app_private.collections where id=resource and owner_id=caller;
   result:=jsonb_build_object('deleted',true);
  else
   update app_private.collections set name=input->>'name',description=input->>'description',revision=revision+1,updated_at=now() where id=resource and owner_id=caller returning * into item;
  end if;
 end if;
 result:=coalesce(result,jsonb_build_object('data',jsonb_build_object('id',item.id,'name',item.name,'description',item.description,'revision',item.revision,'createdAt',item.created_at)));
 if op<>'create' then insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome) values(caller,'collection-'||op,resource,retry_key,hash,result);end if;
 return result;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow then raise exception using errcode='PT422',message='INVALID_CONTENT';
end $$;
alter function public.quizforge_collections(jsonb) owner to quizforge_learner;
revoke all on function public.quizforge_collections(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.quizforge_collections(jsonb) to authenticated;
revoke create on schema public from quizforge_learner;
create index collection_created_page on app_private.collections(owner_id,created_at desc,id desc);
