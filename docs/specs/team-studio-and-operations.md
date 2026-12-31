# Team workflow studio and operations (phases 4 and 5)

## Phase 4

- For authorized designers, lay out the draft left to right, duplicate a selected step with fresh IDs and edit the whole draft with server-owned undo and redo. Keep history bounded and discard redo after a divergent edit. Another designer's change ends the previous history. A published graph is immutable.
- Keep the path rehearsal isolated. Recompute as input changes, show the current step and let the designer try alternative exits without sending traffic or executing writes.
- Model REST and outgoing webhooks as automation steps. Operators register fixed HTTPS destinations, methods and credentials outside the browser. Only approved fields can leave the workspace. Persist a delivery claim before sending, block redirects, bound wait time and never retry an uncertain delivery. Offer a separate failure branch.
- Schedule a completed form for one, daily or weekly runs under its owner. Pin the published version and revalidate access, lookups and form rules at each run. Prevent duplicates after retries, allow cancellation and surface failures.

## Phase 5

- Use the existing staff hierarchy and permissions. Add an organization tree, user-by-role and admin permission matrix, and dated leave coverage for individually assigned approvals. Preserve role restrictions and separation of duties. Return unfinished tasks on expiry.
- Add a persistent per-user dashboard with movable KPI, table and chart widgets. Build reusable SQL reports from registered read-only lists with explicit columns, filters, ordering, grouping and totals. Preserve profile restrictions. Authorize data and downloads separately, including Excel and paginated PDF.
- Verify on disposable SQLite data with two real sessions, mocked outbound calls, local report sources and browser tests. Keep company data and credentials out of repository fixtures.
