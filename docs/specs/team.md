# Shared workspace pilot

The public demo stays standalone. A separate team build uses a same-origin Node 24 API.
Reuse the TypeScript engine to avoid two routing implementations. SQLite on local
disk targets one private installation, with short serialized writes. PostgreSQL and
ASP.NET remain possible future targets. No migration of untrusted browser data.

## Implementation tickets and acceptance criteria

1. API, identity and storage. Use authenticated commands only. Provision users offline.
   Requesters see their own submissions, approvers see work assigned to their role
   and decisions they made, designers manage graphs without access to request data.
   Use server identities, revision checks, transactions, persistent sessions and
   versioned schema. Test isolation, stale writes, invalid payloads and reopen.
2. Team UI. Login/logout, role-aware navigation, await server responses, show
   recoverable errors. No private domain data in localStorage. Keep demo tests green.
3. Workflow management. Copy workflows, edit drafts, validate before activation,
   archive and retain historical versions. Keep pending execution snapshots intact.
4. Request operations. Allow withdrawal by owner, resubmission with a fresh ID
   and traceable comments. Keep terminal history intact.
5. Visibility and notifications. Show accessible workload, time waiting, search
   and actionable updates within the signed-in user's scope.
6. Delivery and localization. Automate checks, provide reproducible setup, isolate
   new UI strings for translation. Check desktop and mobile interaction.
