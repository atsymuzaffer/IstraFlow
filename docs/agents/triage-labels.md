# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the label strings used in the original Vikunja workflow.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

## Vikunja notes

- These are **Vikunja labels**, not bucket states. Workflow state lives in the Kanban buckets (see `issue-tracker.md`); triage roles are orthogonal metadata.
- The `triage` skill is **not installed** in this repo; this vocabulary is currently consumed only by `/to-spec` and `/to-tickets` (which apply `ready-for-agent`).
- Labels are created lazily: before first use, check `labels_list`; if a label is missing, create it with `labels_create` (title = the label string above, pick a distinct `hexColor`).
- Attach labels with `task_labels_add` (`taskId`, `labelId`).
