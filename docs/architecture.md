# IstraFlow architecture

A frontend-only MVP slice (ADR 0001): the entire product — designer, execution engine, approvals, persistence — runs in the browser. The guiding structural rule is that **the domain layer is framework-free**; React is one consumer of a service seam that a real backend can later implement without UI rewrites.

## Module map

```
src/
  domain/            framework-free core — no React imports allowed
    types.ts         domain model: Workflow, WorkflowNode, Edge, Request, Execution, HistoryEvent, Persona, Role
    engine.ts        pure execution engine: validateWorkflow, submit/advance/decide, condition routing, normalizeFormData
    service.ts       workflow service seam: persistence, graph editing, node configuration, validation, decision APIs
    seed.ts          seeded demo workflow (Satın Alma Onay Akışı), roles, personas
    branches.ts      condition branch key constants (match/otherwise)
    client.ts        singleton service instance wired to window.localStorage
  state/             UI-only state (never domain rules)
    uiStore.ts       zustand store: active view, persona, selections; persisted under istraflow:ui:v1
    useDomainState.ts  React binding that mirrors service state and cross-tab sync events
    navigationHistory.ts  History API integration for view/selection navigation
  views/             three primary views: DesignerView, RequestsView, InboxView
  components/        shell/, designer/, requests/, inbox/, ui/, brand/ — presentational adapters
  lib/               formatting, Turkish labels, inbox/requests read-model helpers
scripts/             browser verification scripts (playwright-core, system Chrome/Edge)
```

## Key design decisions

### The service seam is the deep module

`WorkflowService` (`domain/service.ts`) is the single mutation and read seam. Views never encode workflow rules; they derive read models and dispatch intents (`submitRequest`, `approve`, `reject`, `configureWorkflowNode`, graph edits). The engine (`domain/engine.ts`) holds the pure execution semantics — validation rules, routing, history event production — and the service orchestrates it with persistence and identity. `validateWorkflow` is the single validation source: the designer panel, the node configuration panel, and request submission all consume the same output, so validation text can never drift between surfaces.

### Execution snapshot isolation

Submitting a request deep-freezes a copy of the workflow into the Execution. In-flight executions therefore follow the graph as it was at submit time, while the designer keeps evolving the live workflow — editing or even deleting nodes never corrupts a running execution, and edited graphs apply only to new submissions. A consequence: mid-flight graph edits cannot break a running execution; runtime failures after submit are only reachable through warning-only topologies (e.g. a Condition without an `otherwise` fallback, ADR 0002).

### Persistence envelope

Domain state serializes to `istraflow:state:v1` on every mutation inside a versioned envelope with a monotonic revision counter:

- **Hydration guards** validate every persisted node/edge/field structurally; malformed payloads reseed instead of crashing the shell.
- **Revision guard** — before every write the service compares the stored revision; if another tab wrote in between, the mutation is rejected with a Turkish error instead of silently losing data.
- **Cross-tab sync** — `storage` events rehydrate the service in other tabs, so two windows never diverge.
- **Orphaned backup** — payloads that fail hydration (version bump, corruption) are copied to `istraflow:state:orphaned-backup` before reseeding, so user data is never destroyed silently.
- **Degradation surfacing** — failed writes (quota, privacy mode) flip a degraded flag the shell surfaces as a warning instead of claiming success.

### Designer as a thin React Flow adapter

`DesignerView` maps domain workflows to React Flow nodes/edges (`flowMapping.ts`) and translates canvas interactions back into service mutations. Selection, positions, and branch labels round-trip through the domain model; the canvas never owns truth. Node configuration edits go through the non-mutating `validateWorkflowNodeConfiguration` seam first, so the panel can render inline Turkish validation before anything is committed — and `configureWorkflowNode` applies the same analysis atomically.

### UI state vs domain state

Zustand holds only view-local concerns: active view, selected persona, list selections, navigation snapshots. Domain state never enters the store; components read it through `useDomainState`, which subscribes to the service. This split keeps the persistence model single-sourced and makes cross-tab sync a service concern rather than a React one.

## Testing strategy

- **Vitest** against the domain seam (`service.test.ts`, `engine.test.ts`) — validation rules, execution semantics, persistence edge cases, graph editing, snapshot isolation. The service seam is the pre-agreed test boundary: UI code stays thin enough not to need unit tests.
- **Browser verification scripts** for everything visual/interactive: one script per surface plus `verify-e2e.mjs` as the spec acceptance matrix. Scripts assert real DOM state, localStorage contents, and geometry (responsive breakpoints, minimap placement, focus behavior), and fail on any console error.
