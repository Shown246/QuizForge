# 0003: Repository secrets for private free Actions

Status: Accepted engineering refinement, 2026-11-17.
References: FND-08, OPS-01/04/05/07; free-only constraint INV-16.

GitHub deployment environments and their secrets in private repositories require
Pro/Team/Enterprise. The earlier `environment: development` CI baseline therefore
cannot be assumed to work on the chosen private/free setup. No paid upgrade or
public source/storage is authorized.

Use repository Actions secrets/variables. Database credentials are available only
to trusted main-branch push/manual jobs, never pull-request jobs. Backup, journal
and monitor workflows also require a private repository and main ref; backup and
monitor additionally require an explicit OPERATIONS_ENABLED repository variable.
The application PR job uses placeholders only. Repository write access is trusted;
review workflow changes before merging. This is not equivalent to protected
deployment-environment approvals, and no such protection is claimed on Free.

The operator must verify account-wide free compute/storage headroom and zero-spend
controls before enabling scheduled operations. Local tests do not prove runner,
secret configuration or notification delivery. Rollback may remove the new
workflows; never restore the unsupported environment requirement as a free-plan
assumption. No application data/schema migration is needed for this refinement.

Source checked 2026-11-17:
[GitHub environment availability](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).
