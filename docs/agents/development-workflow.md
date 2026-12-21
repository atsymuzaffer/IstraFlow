# Development Workflow

IstraFlow was built with a **structured, skill-driven, specification-first** methodology: application code was written only after a spec and tickets existed in the issue tracker (Vikunja — see `issue-tracker.md`). This public snapshot preserves the workflow as technical documentation; Vikunja-specific steps require a locally configured tracker and are not required to run or test the app.

## Pipeline

```
/grill-with-docs   → sharpen the idea into a plan; produces GLOSSARY.md / ADRs lazily
/to-spec          → synthesize the conversation into a spec, publish to Vikunja
/to-tickets       → break the spec into tracer-bullet tickets with blocking edges
/vikunja-workflow → pick ONE ticket and implement it end-to-end (per ticket, repeat)
/retro            → after a session, improve the agent environment
```

Each stage is a separate user-invoked skill (`triggers: [user]`). The agent must not skip stages or start implementing before tickets exist.

## Per-ticket implementation (`/vikunja-workflow`)

For each implementation ticket, in order:

1. **Read the board first** — resolve the configured board as described in `issue-tracker.md`, then use `view_buckets_list` + `tasks_list`; never assume state.
2. **Check blockers** — every ticket in the ticket's `Blocked by` list must be done. If blocked, pick the next unblocked ticket or stop and report.
3. **Dedup check** — `tasks_list` search before any create; never duplicate tickets.
4. **Claim** — move the ticket to the `Devam Ediyor` bucket and create a dedicated git branch `ticket/<id>-<slug>`.
5. **Implement** — follow the ticket's acceptance criteria exactly; use `/implement` + `/tdd` at agreed seams; no scope creep.
6. **Test** — run the relevant automated tests (and the full suite once at the end, once the project has one).
7. **Review** — run `/code-review` against the ticket's spec; fix findings and commit on top.
8. **Report on the ticket** — comment with implementation notes, test results, and screenshots for UI changes (screenshots committed under `docs/screenshots/` and referenced by path — the MCP has no attachment upload).
9. **Hand off** — move the ticket to the `İncelemede` bucket.

## Approval gates — hard rules

- **Never mark a ticket Done** (the `Bitti` bucket or `tasks_complete`) without explicit user approval.
- **Never merge into `main`** without explicit user approval. Work stays on `ticket/*` branches until the user says otherwise.
- **Never make major architectural decisions** during implementation — those are settled in the specification phase (`/grill-with-docs`, `/to-spec`). If implementation reveals a needed architecture change, stop and escalate.

## Session resume

At the start of every session that involves ticket work:

1. Resolve and read the configured Vikunja board before doing anything else.
2. Check for a `Devam Ediyor` ticket assigned to this workflow — that is unfinished work; resume it (check its branch `ticket/<id>-<slug>`, comments, and uncommitted changes).
3. If no in-progress ticket exists, pick the next unblocked ticket from `Yapılacak`.

## Commits and language

- **Conventional commits** (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:` …), referencing the ticket ID where one exists, e.g. `feat(<ticket-id>): add approval state machine`.
- Communicate with the user in **Turkish**; write code, docs, and commit messages in **English**; write Vikunja ticket titles/descriptions in **Turkish**.

## Unsupported MCP operations

If a needed Vikunja operation has no MCP tool (e.g. reading task relations, uploading attachments), say so explicitly in the ticket comment and the session report instead of silently working around it. See "Known MCP limitations" in `issue-tracker.md`.
