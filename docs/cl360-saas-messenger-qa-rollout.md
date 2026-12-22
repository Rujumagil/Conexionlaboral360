# CL360 1C.6 — preflight and isolated validation

No outbound activation is authorized by this document.

## 2026-12-22 production inspection (read only)

- Existing SaaS membership and application prerequisites: present.
- Canonical conversation message arbiter: partial unique index on (workspace_id, external_message_id) WHERE external_message_id IS NOT NULL.
- Seven new private Messenger tables and six server RPCs: absent.
- Existing connected Messenger configurations: 4; configurations matching active SaaS + client-owned registry + send capability + non-null Vault reference: 0.
- Vault schema/view exists. No credential values or conversation bodies were queried.

The fixture now matches the real partial index. Do not create a redundant global unique index.

## Install order — isolated environment first

1. Confirm a separate disposable PostgreSQL/Supabase environment with the shared Compas One schema; keep the default-disabled runtime and no provider calls.
2. Apply, in order: cl360-saas-messenger-isolation.sql, cl360-saas-messenger-application-links.sql, cl360-saas-messenger-send-authorization.sql, cl360-saas-messenger-receipt-journal.sql, cl360-saas-messenger-history.sql, cl360-saas-messenger-vault-resolver.sql.
3. Run cl360-saas-messenger-readiness-check.sql. Resolve all missing/ACL blockers. Validate scoped read RPC permissions and RLS separately, compare function definitions, run security advisors and isolated tests.
4. Validate real canonical echo writer concurrency and data retention/deletion for private journals and history. Do not enable outbound while these are unresolved.
5. Create or nominate a separate test tenant/page/recruiter/thread with explicit consent. Do not reuse G&C or change any existing connection. Validate credentials through the server-only verification flow; do not print secrets.
6. Only with explicit operator approval and a time-bounded scope, run one controlled message. Evidence: authenticated actor, correct page, one durable claim, Meta receipt, canonical history row, no duplicate. Close the scope afterwards.

No production DDL or data mutation is part of this PR. A merge does not apply these SQL files or activate sending.
