-- Hosted projects can have pre-existing per-role default ACL entries. Revoke
-- both PUBLIC and explicit API-role entries for every new private function.
revoke all on all functions in schema app_private from public,anon,authenticated;
alter default privileges for role postgres in schema app_private revoke all on functions from public,anon,authenticated,service_role;
alter default privileges for role postgres in schema app_private revoke all on tables from public,anon,authenticated,service_role;
revoke all on all tables in schema app_private from public,anon,authenticated,service_role;
revoke all on all functions in schema app_private from service_role;
