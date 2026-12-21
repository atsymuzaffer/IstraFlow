---
name: vikunja-workflow
description: "Work on IstraFlow tickets in Vikunja end-to-end: pick one unblocked ticket, implement it on a dedicated branch, test, review, and move it to In Review. Enforces board-first reads, dedup, blocking dependencies, and approval gates."
---

# Vikunja Workflow

Execute exactly one Vikunja implementation ticket per invocation, following the board conventions in `docs/agents/issue-tracker.md` and the methodology in `docs/agents/development-workflow.md`.

## 0. Orient

Before touching code or the tracker:

1. Read `AGENTS.md`, `docs/agents/issue-tracker.md`, and `docs/agents/development-workflow.md` if not already in context.
2. Check `git status` and `git branch --show-current` — note any uncommitted work or existing `ticket/*` branch.

## 1. Read the board — every time

Resolve the board identifiers as described in `docs/agents/issue-tracker.md`, then call `view_buckets_list` and `tasks_list` (`status: "all"`) with those runtime IDs. Never rely on remembered or assumed board state.

- **Resume check**: if a task sits in the `Devam Ediyor` bucket, that is unfinished work. Check its comments (`tasks_get` with `expand: ["comments"]`), look for its `ticket/<id>-<slug>` branch, and resume it instead of starting something new.
- **Otherwise**, candidates are open tasks in the `Yapılacak` bucket — typically those labelled `ready-for-agent`.

## 2. Select exactly one ticket

- **One implementation ticket at a time.** If the user named a ticket, use it; otherwise pick the highest-priority unblocked candidate and state which one you picked and why.
- **Respect blocking dependencies.** A ticket is startable only when every entry in its `Blocked by` list is done (in the `Bitti` bucket or `done: true`). Verify each blocker with `tasks_get`. If the selected ticket is blocked, say so and pick the next unblocked one — or stop if none exist.
- **Never create duplicate tickets.** If the work requires a ticket that doesn't exist, stop and tell the user — ticket creation happens via `/to-tickets`, not ad hoc.

## 3. Claim the ticket

1. `view_buckets_move_task` → the resolved `Devam Ediyor` bucket.
2. Create a dedicated branch: `git checkout -b ticket/<taskId>-<slug>` from the current `main` (or the agreed base). If a branch for this ticket already exists, check it out instead.
3. `task_comments_create` noting session start (date, branch name).

## 4. Implement

- Follow the ticket's acceptance criteria exactly — they are the contract. Do not add unrequested behavior (scope creep is a review failure).
- Invoke `/implement` for the build loop and `/tdd` at pre-agreed seams where the project has tests.
- Respect `GLOSSARY.md` and `docs/adr/` when they exist; flag contradictions instead of silently overriding.
- Keep commits small and conventional, referencing the ticket: `feat(<ticketId>): ...`.

## 5. Test and review

- Run the relevant automated tests for the touched area; run the full suite once at the end when one exists.
- Invoke `/code-review` against the ticket's spec (the ticket description + its `Spec:` parent). Fix valid findings and commit on top.

## 6. Report and hand off

1. `task_comments_create` with: what was implemented, test results (commands + outcome), review outcome, and any deviations from the acceptance criteria.
2. **UI changes**: commit screenshots under `docs/screenshots/` and reference the repo-relative paths in the comment. The Vikunja MCP has no attachment upload — state this explicitly rather than pretending attachments were added.
3. `view_buckets_move_task` → the resolved `İncelemede` bucket.

## Hard rules — never violate

- **Never** move a ticket to the `Bitti` bucket or call `tasks_complete` without explicit user approval.
- **Never** merge into `main` (or delete the `ticket/*` branch) without explicit user approval.
- **Never** work on more than one implementation ticket per invocation.
- **Never** create tickets, specs, or labels ad hoc — those go through `/to-spec`, `/to-tickets`, or explicit user request.
- If the project has no test suite yet, say so in the ticket comment instead of skipping silently.

## Unsupported operations

The Vikunja MCP cannot list/read task relations or upload attachments (see `docs/agents/issue-tracker.md`). When a step needs them, state the limitation explicitly in your report and use the documented fallback (`Blocked by:` description lines; screenshots via repo paths).

## Language

Report to the user in Turkish. Ticket comments may be Turkish (titles/descriptions are Turkish per project convention); code, commits, and docs stay in English.
