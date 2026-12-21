# IstraFlow MVP Specification

**Status:** Approved — MVP implementation completed for v1.0.0
**Date:** 2026-12-20
**Source:** Phase 1 discovery report (`docs/discovery-report.md`), ADR-0001, `GLOSSARY.md`
**Delivery strategy:** Option C — timeboxed spec-first inside the 1.5-hour window; ~5–7 vertical-slice implementation tickets; P0/P1/P2 priorities govern any scope reduction.

---

## Problem Statement

IstraFlow is a visual business process management and approval workflow platform. For the bootcamp demo, there is no backend, authentication, or database — and only a short delivery window. The problem: demonstrate the product's core value — designing a process visually, submitting a business request, routing it through conditional approval steps, and tracking the outcome — entirely client-side, reliably enough to survive a live demo (including a page refresh).

## Solution

A frontend-only React SPA (Vite + TypeScript) that simulates the full request lifecycle in the browser:

- A **Workflow Designer** canvas (React Flow) where a seeded **Purchase Approval** workflow can be viewed, rearranged, and edited.
- A **Request** submission form that creates an **Execution** traversing the workflow.
- A **Condition** node that routes by request data (amount threshold ₺10,000).
- An **Inbox** filtered by the selected **Persona**'s **Role**, where **Approvals** are approved or rejected with comments.
- An **Execution History** timeline showing every step of each request.
- All state persisted to `localStorage` so the demo survives refresh.

All domain behavior lives behind a single API-shaped service layer (the **workflow engine**), so a real backend can replace it later without touching the UI (ADR-0001).

### Primary demonstration scenario (approved golden path)

1. Designer opens with the seeded **Purchase Approval** workflow: `Start → Form → Condition → Approval → Approval → End`.
2. **Condition:** amount < ₺10,000 → single **Approval** (Manager); amount ≥ ₺10,000 → Manager approval, then Finance Manager approval.
3. Requester submits a purchase request (product, quantity, unit price, total, description).
4. Inbox shows the pending approval for the matching persona; approver approves with a comment → execution advances or completes.
5. Request tracking shows status badge + step-by-step **Execution History**.
6. Rejection → terminal **Rejected** state, visible in history.
7. Designer remains minimally interactive (drag/connect) to prove a live canvas.

## User Stories

### Workflow designer

1. As a **Workflow Designer**, I want to see the seeded Purchase Approval workflow rendered on a canvas, so that I can immediately understand the product's visual core.
2. As a **Workflow Designer**, I want to drag nodes to rearrange the canvas, so that I can demonstrate the designer is live, not a static image.
3. As a **Workflow Designer**, I want to connect nodes with edges, so that I can show process flows can be authored visually.
4. As a **Workflow Designer**, I want to add nodes of each type (Start, Form, Condition, Approval, End) to the canvas, so that I can extend or rebuild a process.
5. As a **Workflow Designer**, I want to delete nodes and edges, so that I can correct the process structure.
6. As a **Workflow Designer**, I want to configure a Form node's fields (label, type, required), so that requesters know what data to supply.
7. As a **Workflow Designer**, I want to configure a Condition node's rule (field, operator, value) and label its outgoing branches, so that requests route correctly.
8. As a **Workflow Designer**, I want to configure an Approval node's target Role, so that the right persona sees the pending approval.
9. As a **Workflow Designer**, I want the designer to validate the workflow and show errors (missing start/end, unreachable nodes, dangling edges, unlabeled condition branches), so that invalid processes cannot silently break requests.
10. As a **Workflow Designer**, I want my edits to persist across refresh, so that the demo state is stable.

### Request creator

11. As a **Requester**, I want to open a "New Request" view listing available workflows, so that I can pick the process to submit against.
12. As a **Requester**, I want a form generated from the workflow's Form node (product, quantity, unit price, total, description), so that I can submit a realistic purchase request.
13. As a **Requester**, I want required-field validation before submission, so that malformed requests never enter the workflow.
14. As a **Requester**, I want to see a computed/confirmed total consistent with the Condition threshold, so that the demo's ₺10,000 routing is credible.
15. As a **Requester**, I want clear success feedback on submission, so that I know the request entered the workflow.
16. As a **Requester**, I want to track my request's status (in progress / approved / rejected) on a list, so that I can follow the business case.
17. As a **Requester**, I want to open a request's detail and see the full Execution History timeline, so that I can explain what happened and when.

### Approver

18. As a **Manager**, I want an Inbox showing only approvals assigned to my Role, so that I act on the right requests.
19. As a **Finance Manager**, I want the same Role-filtered Inbox, so that high-value requests reach me only after Manager approval.
20. As an approver, I want to see the request's form data and current workflow position before deciding, so that my approval is informed.
21. As an approver, I want to approve with an optional comment, so that the decision is recorded meaningfully.
22. As an approver, I want rejection to require a comment, so that the requester always sees why the request failed; blank or whitespace-only rejection comments are refused. Approval comments stay optional.
23. As an approver, I want immediate feedback when my decision advances or completes the execution, so that the demo flow is unmistakable.
24. As an approver, I want decided requests to leave my Inbox, so that the queue only shows pending work.

### Persona switching

25. As a demo user, I want a persona switcher (Requester / Manager / Finance Manager) in the app shell, so that one browser session can demonstrate every role.
26. As a demo user, I want the Inbox and the available decision actions to reflect the selected persona's Role, so that role-based filtering is convincing. The Requests list is intentionally visible to every persona in the demo — the requester must be able to track their own request, and cross-persona visibility serves the demo narrative (ADR-0003); real data-access authorization is V2 scope, while decision authorization is still enforced by the engine per Role.
27. As a demo user, I want persona identity recorded on approval decisions in history, so that the audit trail shows who decided.

### Cross-cutting

28. As a demo user, I want all workflows, requests, executions, and history to survive a page refresh via localStorage, so that the live demo cannot be broken by reload.
29. As a demo user, I want a clear empty state when the Inbox or request list has no items, so that the UI never looks broken.
30. As a demo user, I want status communicated with consistent colors (pending amber, approved emerald, rejected rose), so that state is readable at a glance.

## Implementation Decisions

### Technical architecture

- **Stack (confirmed baseline):** Vite + React + TypeScript SPA; Tailwind CSS dark theme; React Flow for the canvas; Zustand for client state; Geist Sans typography; Lucide React icons; Motion for animations.
- **Frontend-only (ADR-0001):** no backend, auth, or database. The execution engine is simulated in-memory and persisted via `localStorage`.
- **API-shaped service layer:** all domain behavior — workflow validation, request submission, execution advancement, condition evaluation, history recording, persistence load/save — sits behind a framework-free TypeScript service interface. React components and the Zustand store are thin adapters over it; the engine never imports React/DOM APIs. A real backend can later replace the service implementation without UI rewrites.
- **State management:** Zustand holds UI state (selected persona, current view/route) and mirrors of domain state needed for rendering. The service layer remains the source of truth for domain mutations; stores call it rather than mutating domain objects directly.
- **Persistence:** domain state (workflows, requests, executions, personas) serialized to versioned `localStorage` keys on every mutation; rehydrated on boot. Corrupt or missing payload → fall back to seeded data. No sensitive data exists client-side.
- **UI / logic separation:** components render state and dispatch intents (submit, approve, reject, edit node); all rules live in the engine/service. No business rules in components.

### Domain model

Essential properties only; relationships noted. All entities have string `id`s and `createdAt` timestamps unless stated.

- **Workflow** — `id`, `name`, `description?`, `nodes: Node[]`, `edges: Edge[]`. MVP ships one seeded workflow; the collection shape does not preclude more later (multi-workflow management UI is deferred).
- **Node** — `id`, `type: 'start' | 'form' | 'condition' | 'approval' | 'end'`, `position` (canvas coordinates), `label?`, and type-specific `config`:
  - *start / end*: no config.
  - *form*: `fields: FormField[]` where a field has `key`, `label`, `type` (`text` | `number` | `textarea`), `required`, and optional `computed` — a derivation rule (`{ op: 'multiply', operands: [fieldKey, fieldKey] }`). Computed fields are engine-derived with exact decimal arithmetic and render read-only in the UI.
  - *condition*: `rule` = `{ field, operator, value }` (operators cover numeric/text comparison; seeded rule: `total >= 10000`). Branch targets are defined by its outgoing **Edges**, not stored on the node.
  - *approval*: `role` — the **Role** name this node targets.
- **Edge** — `id`, `sourceNodeId`, `targetNodeId`, optional `label` used as the branch key for Condition outgoing edges (e.g. `match` / `otherwise`).
- **Request** — `id`, `workflowId`, `formData` (submitted Form values), `status` mirroring its Execution (`in-progress | approved | rejected | failed`), `createdAt`. `failed` marks a system error (no matching branch, transition cap), distinct from a human rejection.
- **Execution** — `id`, `requestId`, `workflowId`, `workflowSnapshot` (immutable copy of nodes+edges at submission), `currentNodeId`, ordered `steps` (completed node ids), `status` (`running | approved | rejected | failed`), `createdAt`/`updatedAt`.
- **Approval** — not a stored entity; it is the *decision point* an Approval node creates while an Execution is parked on it. Each decision is realized as an **Execution History** event.
- **Role** — named responsibility targeted by Approval nodes. Seeded: `Requester`, `Manager`, `Finance Manager`.
- **Persona** — demo-only stand-in for an authenticated user: `id`, `name`, `role`. Seeded personas map one-to-one to the approver/requester roles. Replaced by real auth in the full product.
- **Inbox** — derived view, not persisted: pending approvals whose Approval node's `role` equals the selected Persona's `role`.
- **HistoryEvent** — append-only record on an Execution: `id`, `executionId`, `seq`, `type` (`submitted | node-entered | approved | rejected | completed | failed`), `nodeId?`, `actor` (persona name or `system`), optional `data` (decision, comment, error detail), `at` timestamp.

### Functional requirements

**Application shell and navigation (P0)**

- Dark-themed shell with sidebar navigation across the three primary views; persona switcher always visible; active view indicated.
- Routing is view-level state (no router dependency required); refresh restores the current view.

**Visual workflow designer (P0)**

- React Flow canvas rendering nodes/edges of the selected workflow; the designer is the visual centerpiece of the app.
- Node palette or add affordance for all five node types; drag to reposition; connect handles to create edges; delete nodes/edges.
- Seeded **Purchase Approval** workflow loads on first run.
- Designer stays interactive during the demo but is secondary to the request flow.

**Node configuration (P0 basic / P1 enhanced)**

- Selecting a node opens a configuration panel: Form → edit fields; Condition → edit rule (field/operator/value) and branch labels; Approval → pick target Role; Start/End → label only.
- P0: functional editing sufficient for the golden path. P1: enhanced panel UX, validation feedback inline.

**Workflow validation (P0 basic / P1 advanced)**

- Engine validates before execution: exactly one Start; ≥1 End; all nodes reachable from Start; every non-End node has ≥1 outgoing edge; Condition nodes have exactly one labeled non-`otherwise` match branch and at most one `otherwise` fallback branch; Approval nodes target a defined Role. A missing fallback is a non-blocking warning because an unmatched Condition without a default intentionally produces a terminal failed Execution (ADR-0002).
- Invalid workflow → submission blocked with human-readable errors; designer surfaces the same errors. P1: richer inline/advanced feedback.

**Request creation (P0)**

- "New Request" view: pick workflow → form rendered from its Form node fields → client-side required/type validation → submit creates Request + Execution and writes `submitted`/`node-entered` history.
- Successful submission navigates to/links the request tracking view.
- Monetary consistency: computed fields (e.g. total = quantity × unit price) are derived by the engine using exact decimal arithmetic (kuruş precision, no floating-point drift). Manually supplied totals are never trusted — mismatches are rejected, as are non-positive operands and invalid monetary values.

**Conditional routing (P0)**

- Condition node evaluates its rule against `Request.formData`; the first outgoing edge whose branch matches is followed; an `otherwise`/default branch catches non-matches; no match and no default → Execution `failed` with a history event.
- Seeded rule routes total ≥ ₺10,000 through Manager **then** Finance Manager; below threshold through Manager only.

**Approval and rejection (P0)**

- Reaching an Approval node parks the Execution and creates a pending approval for the node's Role.
- Approve (optional comment) → Execution advances along the Approval node's outgoing edge. Reject (**required comment** — blank or whitespace-only comments are refused at both UI and engine level) → Execution `rejected`, terminal.
- Every decision writes an `approved`/`rejected` HistoryEvent with actor persona, comment, timestamp.

**Persona-based inbox (P0)**

- Inbox lists pending approvals for the selected Persona's Role only; switching persona re-filters instantly; decided items disappear.
- Request detail shows form data, current position, status badge, and full history timeline.

**Execution history (P0)**

- Ordered, append-only timeline per Execution covering submission, node entries, decisions, completion/failure; rendered newest-or-sequential with clear event types and actors.

**LocalStorage persistence (P0)**

- All domain state persists across refresh; versioned payload; corrupt/missing data reseeds to the demo initial state.

### Workflow execution rules

- **Valid structure:** as defined under Workflow validation. The engine refuses to start an Execution on an invalid Workflow (defense in depth beyond UI validation).
- **Start behavior:** on submission the Execution enters the Start node and immediately advances along its outgoing edge.
- **End behavior:** reaching an End node completes the Execution → Request status `approved`.
- **Condition evaluation:** rule over `formData`; first matching labeled branch wins; `otherwise` default branch; unmatched with no default → `failed`.
- **Failure propagation:** when an Execution fails, its Request transitions to `failed` with the same `failed` history event; failed executions are terminal and refuse approval/rejection decisions.
- **Approval transitions:** Approval node has exactly one outgoing edge; approve continues, reject terminates as `rejected`.
- **Rejection:** terminal. No resubmit flow in MVP (deferred).
- **Invalid workflow handling:** blocked at submit time with listed errors; in-flight Executions are immune because they run on a snapshot (below).
- **Loop prevention:** engine enforces a hard cap on node transitions per Execution (e.g. 100 steps); exceeding it marks the Execution `failed` and records a `failed` history event. Cycles may be drawn but cannot loop forever.
- **Workflow edits during active requests:** each Execution stores an immutable `workflowSnapshot` taken at submission. Designer edits affect only *new* submissions; in-flight Executions are unaffected. No versioning UI in MVP.

### UI/UX requirements

- **Preserve approved tokens:** background `#09090B`, sidebar `#101012`, surface `#18181B`, border `#27272A`, primary accent `#6366F1`; Geist Sans; Lucide icons; Motion animations; premium dark SaaS quality — avoid generic AI-dashboard aesthetics.
- **Status colors:** pending amber, approved emerald, rejected rose.
- **Three primary views:** (1) **Workflow Designer** — canvas centerpiece; (2) **Requests** — new-request form + request list/detail with history timeline; (3) **Inbox** — persona-filtered approvals. Persona switcher lives in the shell, visible on all views.
- **States:** loading (brief rehydration), empty (Inbox/requests with no items — polished per P1), error (validation failures, failed executions, corrupt storage reseed notice optional), success (submission, decision recorded).
- **Detailed visual design is NOT finalized here** — a dedicated frontend-design phase follows this spec.

## Testing Decisions

- **Single seam (confirmed with user):** the workflow engine's service API — the framework-free TypeScript module exposing validation, submit, approve/reject, condition evaluation, and persistence load/save. All domain tests drive this API exactly as the UI would; no React rendering in tests. This is the highest and only behavioral seam; UI is covered by manual acceptance criteria.
- **What makes a good test:** assert external behavior only — given a workflow + request, when an action is invoked, then the resulting Execution state, routing, and history events are correct. No assertions on internal data structures, component trees, or implementation details.
- **Modules tested through the seam:** workflow validation rules; execution engine (golden-path routing, threshold branches, approval advance, terminal rejection, condition no-match failure, step-cap loop guard, snapshot isolation from later edits); persistence round-trip and corrupt-payload reseed via the same API surface.
- **Prior art:** none — this is the project's first test suite. Minimal **Vitest** setup is justified for the engine seam even though comprehensive suites (xUnit/Vitest/Playwright breadth) remain deferred; see Further Notes.
- **Manual verification:** all UI acceptance criteria below are verified by hand against the running app; screenshots for ticket reports go under `docs/screenshots/`.

## Acceptance Criteria

**Golden path — low value (amount < ₺10,000):**

- **Given** the seeded Purchase Approval workflow and a Requester persona, **When** a request with total < ₺10,000 is submitted, **Then** the Execution routes through Form → Condition(match) → Manager Approval → End, and the Request status becomes `approved` after the Manager approves.
- **Given** that request, **When** the Manager opens the Inbox, **Then** exactly that request's approval is listed; after approval it disappears and the history shows `submitted`, node entries, and the `approved` decision with the Manager persona and comment.

**Golden path — high value (amount ≥ ₺10,000):**

- **Given** a submitted request with total ≥ ₺10,000, **When** the Manager approves, **Then** the Execution advances to the Finance Manager Approval (still `in-progress`); **When** the Finance Manager persona approves, **Then** the Execution completes and the Request is `approved`.
- **Given** the same request while pending at Finance, **When** the Manager persona views the Inbox, **Then** the request is NOT listed (Role filtering).

**Rejection:**

- **Given** any pending approval, **When** the responsible persona rejects with a comment, **Then** the Execution is `rejected` (terminal), the Request shows `rejected`, and history records the rejection; **When** any persona views the Inbox afterwards, **Then** the request no longer appears.

**Validation and failure:**

- **Given** a workflow edited into an invalid state (e.g. End node deleted), **When** a new request is submitted, **Then** submission is blocked and validation errors are shown.
- **Given** a Condition with no matching branch and no default, **When** execution reaches it, **Then** the Execution fails with a `failed` history event rather than hanging.

**Persistence:**

- **Given** requests/executions/history in progress, **When** the page is refreshed, **Then** all state is restored identically and in-flight executions continue correctly.

**Designer:**

- **Given** the Designer view, **When** the user drags a node, draws an edge, and edits a node's config, **Then** changes are reflected on canvas and survive refresh.

**Manual verification scenarios:** submit low-value request end-to-end; submit high-value request through both approvals; reject a request; switch personas mid-flow; refresh during a pending approval; break the workflow in the designer and attempt submission.

## Feature Priorities

Preserved from the approved discovery scope. If the window runs short, reduce per these tiers — never skip a stage silently.

| Priority | Items |
|---|---|
| **P0 — Must have** | Application shell and navigation; persona switcher; seeded purchase approval workflow; functional visual workflow designer incl. basic node configuration; request submission; conditional execution engine; approval and rejection; execution history; localStorage persistence |
| **P1 — Should have** | Node configuration panel enhancements; advanced validation feedback; mini-map; responsive layout refinements; polished empty states |
| **P2 — Nice to have** | Advanced animations; additional micro-interactions; non-essential visual enhancements |

## Out of Scope

Deferred to the full product (do not build, do not design for beyond the noted seams): authentication / ASP.NET Core Identity, ASP.NET Core backend, EF Core, PostgreSQL, REST API, Docker Compose, GitHub Actions CI, email notifications, real persistence, resubmit flow, workflow versioning UI, multi-workflow management UI, dashboard analytics, comprehensive xUnit/Vitest/Playwright suites, deployment pipeline. Full-stack stack choice (§6.2 of discovery) and real RBAC model (§6.3) remain undecided.

## Definition of Done

- Working end-to-end purchase approval demo (both threshold branches + rejection).
- No critical runtime errors.
- Working persistence across page refresh.
- Correct persona-based Inbox filtering.
- Correct workflow routing per the execution rules.
- Consistent visual identity per approved tokens.
- Successful production build.
- Manual acceptance verification of all criteria above.

## Further Notes

- **Ticket slicing:** this spec is designed to split into ~5–7 vertical implementation tickets during `/to-tickets` (likely: app shell + personas + persistence foundation; seeded workflow + designer basics; engine core + request submission; approvals + inbox; history/tracking; validation + polish). Blocking edges follow the tracer-bullet order.
- **Test-runner tension (resolved):** the discovery cut list defers "Vitest suites," but `/vikunja-workflow` mandates `/tdd` at agreed seams — a minimal Vitest setup covering only the engine seam is therefore in MVP scope; comprehensive suites stay deferred.
- **Snapshot decision:** workflow edits never mutate in-flight executions because each Execution carries an immutable graph snapshot — chosen over live-reference (fragile under edits) and versioning (out of scope).
- **Demo reliability:** localStorage + snapshot semantics exist specifically so a page refresh mid-demo cannot corrupt the scenario (ADR-0001).
- **Next phase:** dedicated frontend-design phase will produce detailed visual designs before/alongside implementation tickets; this spec fixes structure, behavior, and tokens only.
