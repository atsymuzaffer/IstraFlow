# MVP retrospective

A retrospective on the autonomous build of the IstraFlow MVP slice: seven implementation tickets managed in Vikunja, each on a dedicated branch with test-first implementation, independent review, browser verification, and a local merge into `main`.

## What worked well

- **The service seam as the test boundary.** Agreeing during the spec phase that the framework-free workflow service is the testing seam paid off repeatedly: the Vitest suite covers validation, execution, persistence, graph editing, and snapshot isolation without touching React, and the browser scripts only need to verify projection and interaction rather than rules.
- **Test-first held up under autonomy.** Every behavior change in the final hardening round started as a red test (duplicate condition branches, orphaned-envelope backup, hydration guards). The red step caught wrong assumptions early — most notably that mid-flight executions cannot fail from graph edits, because snapshot isolation is doing exactly what it was designed to do.
- **Browser verification scripts as the acceptance matrix.** One script per surface plus `verify-e2e.mjs` gave fast, repeatable evidence and doubled as regression detectors: the keyboard-deletion regression introduced by the accessibility fix was caught by `verify-designer.mjs` within minutes, not by a user.
- **Two-axis independent review.** Splitting Standards and Spec reviews into parallel fresh-context agents produced findings a single reviewer would have rationalized away — including the spec-contradiction questions that became ADR 0003.
- **Vikunja board discipline.** Board-first sequencing with blocking dependencies meant zero time spent deciding what to work on; ticket comments and status transitions made implementation evidence easy to reconstruct.

## What was hard

- **Windows UTF-8 corruption.** Shell redirection silently corrupted Turkish characters in source files mid-session. Recovery cost a careful reset to HEAD content plus re-application with UTF-8-safe editing tools. The lesson is now written into AGENTS.md: never edit Turkish-containing sources through shell redirection on this machine.
- **Focus management is a system, not a feature.** Moving focus into the configuration panel (an accessibility requirement) regressed the canvas Delete shortcut twice in two different ways: first because the panel is outside React Flow's pane so key events never reached the canvas binding, then because focus landing on the close button mid-keypress let the same Enter press re-close the panel. Both failures were invisible to unit tests and only surfaced in real browser interaction — a strong argument for the browser-matrix approach, and a reminder that keyboard interaction is an end-to-end property.
- **Spec ambiguity adjudication.** Story 26's "visible requests reflect the persona's Role" vs demo continuity, and story 22 vs line 152 on rejection comments, could not be resolved by reading harder. Recording the interpretation as ADR 0003 with explicit reconsideration triggers was the right outlet — but it is a decision a human product owner should confirm.

## What we would do differently

- **Introduce focus management earlier and test it as a first-class scenario.** Keyboard paths (Enter-to-open, Escape-to-close, Delete-to-remove, arrow-key menus) should have had browser assertions from the first designer implementation slice onward rather than being retrofitted in the hardening round.
- **Version the persistence envelope from day one with a migration story.** The orphaned-backup mechanism is a safety net, not a migration framework; a real product line would want schema migrations instead of reseeds.
- **Keep verify scripts free of tautologies.** Two assertions (`panelInsideCanvas`, element-existence checks) passed vacuously for a long time. Every geometric or selection assertion should be written to fail when the feature regresses — a meta-test mindset worth adopting when the scripts are first written.

## Carry-overs beyond the MVP

- Engine/service validation-rule overlap and the size of `engine.ts` are accepted as deliberate MVP simplifications; if the domain grows, the engine deserves a split into validation, routing, and event-production modules behind the same seam.
- Real authentication replaces personas and makes request ownership a first-class field — at which point ADR 0003 is superseded and the Requests list should become per-user.
- The orphaned-backup key, revision guard, and cross-tab sync are production-shaped ideas running on localStorage; they map naturally onto an offline-capable client of the real backend.
