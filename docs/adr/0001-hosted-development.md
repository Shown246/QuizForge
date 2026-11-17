# 0001: Docker-free hosted development

Status: Accepted by the product owner, 2026-11-17.

M0 FND-03 originally required local Supabase. The owner excludes Docker on
this Windows workstation and selected an isolated hosted Supabase development
project. Keep the application local, and run database/Auth integration against
that dedicated project. Never fall back to production.

Use Node PostgreSQL connections for ordered transactional migrations and real
role/concurrency tests. These do not require container-backed CLI commands.
Pin the Supabase CLI for supported remote tooling; generate storage types through
SQL catalog introspection so type generation has no container dependency. Test identities are
synthetic and created with the Auth administrative API without sending email;
verification state comes from Auth, never user metadata. Use generated test
links where tokens are needed. Actual Gmail delivery remains an M1/M5 gate.

Commands must validate an explicit development project reference before database
mutation. Apply forward migrations; do not reset a hosted Auth project or drop
shared schemas. Fresh/upgrade checks use disposable application fixtures and
tracked migration history. Hosted infrastructure needs network access and project
credentials in ignored environment files or protected CI secrets.

This supersedes the local-stack portions of ARCHITECTURE sections 14.1 and
TASKS FND-03; other boundaries, free-service constraints, and real-role evidence
remain required. Reverting to local development later changes tooling only.
