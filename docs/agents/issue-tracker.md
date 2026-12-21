# Issue tracker workflow: Vikunja

This document preserves the Vikunja MCP tracker workflow used during IstraFlow's original development as a reusable methodology artifact. The public repository does not include the private development board or any connection details. Use this workflow only with a locally configured `vikunja` MCP server.

## Public-repository boundary

- Keep Vikunja hostnames, board configuration IDs, tokens, and MCP credentials out of the repository.
- MCP credentials belong in the local client or secrets configuration, never in tracked files.
- Treat project, view, and bucket IDs as runtime configuration: resolve them through the MCP server, use them in memory, and do not write them back into docs, commits, or tickets as connection details.

## Board resolution

At the start of ticket work, resolve the current board through the MCP server rather than relying on hard-coded IDs:

1. Call `projects_list` and select the IstraFlow board.
2. Call `project_views_list` for that project and select the Kanban view.
3. Call `view_buckets_list` for that project/view and map bucket titles to their current IDs.
4. Use the resolved IDs for subsequent MCP calls in that session; re-read the board instead of assuming state.

### Kanban bucket titles

| Bucket title | Workflow state |
| --- | --- |
| `Yapılacak` | Backlog / To Do (default bucket for new tasks) |
| `Devam Ediyor` | In Progress |
| `İncelemede` | In Review |
| `Bitti` | Done (done bucket) |

## Language rules

- **Ticket titles and descriptions are written in Turkish.**
- Acceptance criteria checklists inside descriptions may use English technical terms where no natural Turkish equivalent exists.
- Code, commit messages, and documentation stay in English (commits: conventional commits).

## Conventions

All operations go through `mcp_call_tool` on server `vikunja`. Run `mcp_list_tools` first if tool schemas are uncertain. `<projectId>`, `<viewId>`, and `<bucketId>` below mean the runtime values resolved through the steps above.

- **List projects**: `projects_list` (`status`, `search`, `page`, `perPage`).
- **Read project views**: `project_views_list` (`projectId`).
- **Read Kanban buckets**: `view_buckets_list` (`projectId`, `viewId`).
- **List tasks**: `tasks_list` (`projectId`, optional `viewId`, `status: open|done|all`, `search`, `page`, `perPage`). Use `search` for dedup checks before creating anything.
- **Read a task**: `tasks_get` (`id`, `expand: ["comments", "buckets", "subtasks"]`).
- **Create a task**: `tasks_create` (`projectId`, `title`, `description`, optional `priority`, `dueDate`). New tasks land in the default bucket (Yapılacak).
- **Update a task**: `tasks_update` (`id`, fields to change).
- **Move a task between buckets**: `view_buckets_move_task` (`projectId`, `viewId`, `bucketId`, `taskId`). This is how workflow state changes are expressed — prefer it over `tasks_complete`.
- **Complete a task**: `tasks_complete` (`id`). Only with explicit user approval (see development-workflow.md).
- **Comment on a task**: `task_comments_create` (`taskId`, `comment`); read with `task_comments_list` / `task_comments_get`.
- **Labels**: `labels_list` / `labels_create` / `labels_update`; attach with `task_labels_add` / `task_labels_remove` / `task_labels_replace` (`taskId`, `labelId`).
- **Task dependencies**: `task_relations_create` (`taskId`, `otherTaskId`, `relationKind`). Direction is `taskId -> otherTaskId`:
  - "A blocks B" → `taskId: A`, `otherTaskId: B`, `relationKind: "blocking"`.
  - "B is blocked by A" → `taskId: B`, `otherTaskId: A`, `relationKind: "blocked"`.
  - Both express the same link; Vikunja stores both directions automatically.
  - Other kinds: `subtask`/`parenttask` (spec → ticket hierarchy), `precedes`/`follows` (soft ordering), `related`.
  - Remove with `task_relations_delete`.
- **Bulk update**: `tasks_bulk_update` (`taskIds`, `values`).
- **Assignees**: `task_assignees_add` / `task_assignees_list` / `task_assignees_remove` / `task_assignees_replace`.

## Never do

- **Never create a duplicate ticket.** Before any `tasks_create`, run `tasks_list` with `search` (and check parent/spec context). If a matching open ticket exists, update or comment on it instead.
- **Never mark a ticket Done** (the `Bitti` bucket or `tasks_complete`) without explicit user approval.
- **Never delete tracker data** as a shortcut; `tasks_delete` exists but may be in safe mode — do not rely on it.

## Known MCP limitations (report, don't silently work around)

- There is **no tool to list/read task relations** — only `task_relations_create`/`task_relations_delete`. To evaluate blocking state, read each ticket's `Blocked by` line in its description and check the blocker's done status via `tasks_get`. Always write blocking edges BOTH as native relations AND as a `Blocked by:` line in the description.
- **`task_relations_create` may fail with `401 Unauthorized` in restricted Vikunja deployments** on `POST /api/v2/tasks/{id}/relations`. This is environment-specific rather than a payload contract. If it occurs, keep blocking edges in the `Blocked by:` description lines, retry the native relation once, and report the limitation instead of silently working around it.
- There is **no attachment-upload tool**. For screenshots, commit them under `docs/screenshots/` (or the ticket's spec folder) and reference the repo-relative path in a comment.
- `tasks_get` does not expose a `relations` expand option; plan accordingly.

## When a skill says "publish to the issue tracker"

Create a Vikunja task in the resolved project via `tasks_create`, then apply labels / relations as the skill requires. Ticket text is in Turkish.

## When a skill says "fetch the relevant ticket"

Read it with `tasks_get` (expand `comments`, `buckets`, `subtasks` as needed).

## Specs and tickets structure

- A **spec** is a Vikunja task (title prefix `Spec:`) describing the feature; its implementation tickets reference it in their description (`Spec: <taskId>`) and link via `subtask`/`parenttask` relations where useful.
- **Tickets** are Vikunja tasks created by `/to-tickets`, each carrying acceptance criteria as a markdown checklist in the description and blocking edges as native relations + a `Blocked by:` line.
- **Blocking edges**: a ticket is startable only when every ticket in its `Blocked by` list is done (`done: true` or in the `Bitti` bucket).

## Wayfinding operations

Used by `/wayfinder` (if installed later). The **map** is a single task; **child tickets** are tasks related to it via `subtask`/`parenttask`. Frontier = open children with no open blockers.
