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
monitor additionally require their separate BACKUPS_ENABLED and MONITORING_ENABLED
repository variables. They are independently gated so enabling a proven backup
does not start alerts for intentionally deferred mail/worker setup.
The application PR job uses placeholders only. Repository write access is trusted;
review workflow changes before merging. This is not equivalent to protected
deployment-environment approvals, and no such protection is claimed on Free.

The operator must verify account-wide free compute/storage headroom and zero-spend
controls before enabling scheduled operations. Local tests do not prove runner,
secret configuration or notification delivery. Rollback may remove the new
workflows; never restore the unsupported environment requirement as a free-plan
assumption. No application data/schema migration is needed for this refinement.

The external GitHub monitor runs hourly rather than creating 96 private runner
jobs per day. It evaluates the unchanged five-minute mail/26-hour backup and
capacity thresholds; notification within five minutes is not claimed. Actual
account-wide included compute is now a credit amount, shared with other eligible
products. If a provider reports credits instead of minutes, express both used and
allowance in the same documented Linux-equivalent units before recording the
runner_minutes observation; their ratio is unchanged. Do not assume an old fixed
minute allowance. The owner confirms no saved GitHub payment method, so excess
usage is blocked rather than billed; current free headroom still needs measurement.

Source checked 2026-11-17:
[GitHub environment availability](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).
