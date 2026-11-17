create or replace function public.quizforge_account() returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid:=app_private.account_gate(); result jsonb;
begin
 select jsonb_build_object('id',user_id,'status',status,'registeredAt',registered_at,'verifiedAt',verified_at)
 into result from app_private.profiles where user_id=caller;
 return result;
end $$;
