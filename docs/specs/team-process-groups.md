# Team pilot — connected processes

Use the existing graph, request snapshot, SQLite workspace transaction and SQL journal. The new automation card has four modes. Approval actions are selected by stable code, separate from their Turkish captions.

| Item | Behavior and acceptance |
| --- | --- |
| 08 | The active approval role can choose a named action with an optional extra role, required fields and a reason. Forged codes, simultaneous voting and missing reasons are rejected. The history records the selected action. |
| 09 | Typed execution variables are assigned from normalized fields or saved reads. Client commands cannot supply variable values. Reset variables on correction. |
| 10 | Run an authorized saved list as the original requester. Route an empty result or a read failure separately, or stop. A failed read never becomes a zero amount. |
| 11 | Match a field, a variable or a prior decision against uniquely labelled exits with a mandatory fallback. |
| 12–13 | Launch a bounded group of active child processes using explicit mappings. Keep separate IDs and snapshots. Required branches must finish successfully before continuation. Independent work stays linked but does not hold up the parent. Rejection, cancellation, failure or timeout of a required branch stops normal continuation or opens an explicitly configured human review. |
| 14 | Show the live execution path and navigate between related requests only if they are already visible to the viewer. Never grant access by association. |
| 15 | Create children and resolve joins under the workspace lock. A completed join can enter SQL once. Preserve the existing unique journal and operator review for ambiguous outcomes. |

The pilot uses a single workspace. External reads run outside the write lock with entry and identity rechecks. Existing timer polling can recover parked automation. It must not replay a SQL write after a crash.
