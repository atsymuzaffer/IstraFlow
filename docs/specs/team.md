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

### Request operations extension

Delegate one pending step to a different account with the same role, without
changing the snapshot. At 24 elapsed hours waiting, raise priority and reopen
delegated work to the entire original role. This is a pilot policy and never
auto-approves a request. Allow owners to add up to five PDF/PNG files per
running request (1 MiB each). Store the bytes separately and authorize each
download against current visibility. Never render uploaded files inline.

## Studio and work center

The shared edition separates administration and daily work. The public
standalone demo remains a sandbox with no server access.

1. Authorize Studio operations only for Admin, including creating processes
   independently from a purchase graph. Do not grant legacy Designer accounts
   access to external data. Give users a work center with actionable assignments,
   personal status, search and a catalog of published processes.
2. Let an administrator build read-only lookups from approved connections in
   a visual editor. Connection credentials stay outside the workspace. Allow
   only known tables and columns, bind all filter values and cap results.
   Exercise the editor with a built-in reference catalog and an external
   SQLite database. Support trusted Microsoft SQL Server connections over TLS.
3. Bind a lookup to a form field and check its value at submission. Preserve
   the selected display label even if reference data changes later. Add dates,
   times, email, lists and checkbox controls with shared validation. Exercise
   the full admin to requester to approver path in a browser.

## Approved company pilot

Separate the admin workspace from personal tasks. Manage organization, roles,
accounts and scoped studio permissions server-side. Preserve historical actors,
revoke sessions on access changes, protect the last administrator, reassign
pending work and disallow self-approval. Offer a process catalog, a personal
queue, reusable form controls, per-step decision captions, mandatory rejection
reasons and a chronological route with comments. Keep standalone demo behavior.

The latest scope extends read-only lookup sources with a distinct opt-in SQL
mutation step. Compile a restricted INSERT, UPDATE or DELETE statement with
named form parameters, approved target tables and single-row enforcement.
Use validated current form values, never interpolate strings. Persist the
intent before external execution. A write with unknown outcome must not retry
automatically. Record the outcome without exposing credentials or SQL to users.
Test against disposable data only. No production connections or main merge.

## Operator tools and integration acceptance

Restrict process starts by optional role, branch and department on both the
catalog and the API. Treat organization-wide aggregate reports and file
exports as separate permissions. A backup must be restorable to a new file,
preserve workflow history and attachments, expire old sessions, and refuse
to overwrite an existing database.

SQL editors may use a column mapper or a restricted SQL statement with the
same parameter binding semantics. Preview validates source, columns, variables
and write policy without executing DML. Editing one view must not silently
change a stored command. Support filters scoped to company profile fields.
