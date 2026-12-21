# Final review report — IstraFlow MVP

This report aggregates the review activity across the MVP build: per-ticket two-axis reviews, the project-wide parallel review, and the hardening round that followed it. Verification evidence lives in the Vitest suite, the browser verification scripts, and `docs/screenshots/`.

## Review rounds

### 1. Per-ticket reviews

Every ticket branch was reviewed before its local merge with the two-axis method (Standards ∥ Spec) using fresh-context parallel reviewers. Notable outcomes:

- **Approval inbox and routing:** conditional-routing approval semantics corrected before merge.
- **Execution history:** history read-model review found no merge blockers; symmetry/readability fixes applied.
- **Workflow designer:** no merge-blocking findings; dot-grid strength, toast timing, panel motion, and palette semantics aligned to DESIGN.md.
- **Node configuration:** branch-write contract hardened (complete unique outgoing-edge replacement); computed-field derivations exposed in the panel.
- **Validation and polish:** validation configuration gaps closed (condition config validation, dangling-edge node references, accessible duplicate-field errors, form validation moved out of the UI layer into the domain seam).

### 2. Project-wide parallel review

After the final acceptance matrix first went green, parallel read-only review passes covered the whole project: spec conformance, architecture, domain correctness, design fidelity, state management, persistence, accessibility, UI copy, verification-script quality, performance, and security.

**Critical/High findings — all fixed in the hardening changeset:**

- Shallow hydration guards let malformed persisted nodes crash the engine → deep per-element validation, reseed instead of blank screen.
- Cross-tab last-writer-wins data loss → revision-guarded writes plus `storage`-event sync; conflicting writes now fail loudly in Turkish.
- Persistence write failures silently swallowed → degraded flag surfaced as a banner; UI no longer claims durability it doesn't have.
- PersonaSwitcher focus loss → focus restoration, arrow-key listbox navigation, Escape/outside-click handling.

**Medium/Low findings fixed in the same round:** validation severity conveyed by text and distinct icons (not color alone); config panel focus management with Escape; request form `aria-describedby`/`aria-required`; explicit request selection surviving status filters; approval comment reset across sequential steps; honest error toast when an approval is followed by downstream failure; dot-grid token, flat resting nodes, token-based input focus rings per DESIGN.md; 32px touch targets; reduced-motion zoom; condition branch-kind duplication rejected; orphaned-envelope backups; verify-script tautologies replaced with geometric/selection assertions; stale AGENTS.md verification section.

**Documented rather than fixed:** spec ambiguities resolved in ADR 0003 (cross-persona requests list, optional rejection comment, any-persona submission); engine/service validation overlap and `engine.ts` size accepted as deliberate MVP simplifications (see retrospective carry-overs).

### 3. Two-axis review of the hardening changeset

The hardening changeset was reviewed with the same parallel method.

**Standards axis — 2 hard violations, both fixed in the follow-up changes:**

1. Delete failure reused the save-failure copy ("Yapılandırma kaydedilemedi.") — now a deletion-specific message (DESIGN.md §1 voice).
2. Field-delete icon used a 1.8px stroke at 14px — corrected to the spec'd 2px (DESIGN.md §7).

Judgement calls acted on: focus no longer drops to `<body>` after keyboard deletion (moves back onto the canvas); dead defensive check in `moveWorkflowNode` removed by construction; nested live regions deduplicated; duplicated issue-target literals extracted into one const; invalid default in the test `envelope` helper removed; the persistence banner moved to the rose system-error token per DESIGN.md §2 semantics; the React-Flow-internal class dependency in focus restoration is now documented and covered by browser assertions.

**Spec axis — 6 findings:**

- **F1 (escalated):** the cross-persona Requests list deviates from story 26's literal text. Resolution recorded in ADR 0003 with a reconsideration trigger; flagged for product-owner confirmation in the final report.
- **F2 (fixed):** the revision guard adopted on `!==` instead of `>` — a reseeded tab's lower revision could regress newer state. Now strictly newer-wins, covered by a dedicated Vitest case.
- **F3/F4 (accepted):** optional reject comments and any-persona submission are faithful readings of a self-contradictory spec, documented in ADR 0003.
- **F5 (accepted):** History API back/forward integration is mild unrequested scope; harmless and router-free.
- **F6 (accepted hardening):** cross-tab sync, orphaned backups, degradation banner, deep payload validation — all consistent with the spec's demo-reliability intent.

## Residual risks accepted for the MVP

- No schema migration framework: version bumps reseed (with an orphaned backup) rather than migrate. Acceptable for a demo slice; wrong for production.
- Multi-version tab skew (two tabs running different app versions) is bounded by versioned reseeds but not graceful.
- `engine.ts` cohesion: validation, routing, and event production live in one module; splitting is deferred until the domain grows.
- React Flow internal class names are used for focus restoration; covered by browser assertions that fail loudly if the library changes them.

## Post-review resolution (2026-12-21)

The product owner ruled on the two escalated ADR-0003 questions after this report was written:

- **F1 resolved — approved as implemented:** the cross-persona Requests list stays; spec story 26 was amended to match. Real data-access authorization is V2 scope; engine-level role authorization for decisions remains enforced.
- **F3 resolved — behavior changed:** rejection comments are now **required** (blank or whitespace-only refused at both UI and engine level); approval comments remain optional. Spec story 22 and the approval/rejection section were amended; ADR-0003 is marked Accepted.
