<p align="center">
  <img src="docs/design/assets/istraflow-readme-banner.svg" alt="IstraFlow — Make work flow." width="640" />
</p>

<p align="center">
  <strong>Visual workflow automation and approval management in the browser.</strong>
</p>

<p align="center">
  <a href="https://istraflow.vercel.app/"><img alt="Live Demo" src="https://img.shields.io/badge/Live%20Demo-istraflow.vercel.app-6366F1?style=for-the-badge" /></a>
</p>

<p align="center">
  <strong><a href="https://istraflow.vercel.app/">Open the live demo</a></strong> — no signup required; demo data stays in your browser.
</p>

<p align="center">
  <a href="README.tr.md">Türkçe sürüm</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img alt="Release v1.0.0" src="https://img.shields.io/badge/release-v1.0.0-6366F1" /></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-10B981" /></a>
  <img alt="Status: MVP demo" src="https://img.shields.io/badge/status-MVP%20demo-10B981" />
  <img alt="React 19.3.1" src="https://img.shields.io/badge/React-19.3.1-149ECA" />
  <img alt="TypeScript 5.9.3" src="https://img.shields.io/badge/TypeScript-5.9.3-3178C6" />
  <img alt="Vite 8.4.2" src="https://img.shields.io/badge/Vite-8.4.2-646CFF" />
  <a href="#testing-methodology"><img alt="107 Vitest tests passing" src="https://img.shields.io/badge/Vitest-107%20tests%20passing-10B981" /></a>
  <a href="#testing-methodology"><img alt="63 browser acceptance checks passing" src="https://img.shields.io/badge/browser%20matrix-63%20checks%20passing-10B981" /></a>
</p>

## Team pilot

For the shared Node 24 and SQLite edition see [team setup and operating limits](docs/team.md).
It adds authenticated users, workflow publishing, request operations, an activity
overview and in-app notifications. The public demo and the MVP description below
remain scoped to browser storage. Use Node 24 for repository tests.

## Product overview

IstraFlow is a visual business process management (BPM) and approval workflow demo. It demonstrates the complete lifecycle of a purchase request — visual process design, request submission, conditional routing, sequential approvals, rejection, and execution tracking — as a frontend-only React application.

The product UI is Turkish. The engineering documentation is English. All demo data is seeded locally and persisted in browser `localStorage`; there is no backend, authentication layer, database, or external service dependency at runtime.

IstraFlow was built as a bootcamp graduation project and as a portfolio-quality example of specification-first, AI-assisted software development.

## Quick demo

The hosted demo runs at [istraflow.vercel.app](https://istraflow.vercel.app/). No signup or backend account is required; it is the same frontend-only MVP, and all demo data is stored only in your browser's `localStorage`.

Try the purchase approval scenario:

1. Open **Talepler** → **Yeni Talep** and submit a purchase request. Use a total below ₺10,000 to route to a single Manager approval, or ₺10,000 and above to route through Manager → Finance Manager.
2. Use the persona switcher to act as **Mert Aydın** (Requester), **Elif Şahin** (Manager), or **Zeynep Kaya** (Finance Manager).
3. Open **Onaylar** as the Manager or Finance Manager, approve with an optional comment, or reject with a required explanation.
4. Return to **Talepler** and inspect the execution history timeline.

Because persistence is browser-local, clearing the site data or running `localStorage.clear()` resets the demo to its deterministic seed state. A fuller Turkish walkthrough is available in [docs/demo-klavuzu.md](docs/demo-klavuzu.md).

## Screenshots

### Visual workflow designer

The React Flow canvas is the product centerpiece: typed nodes, branch labels, validation state, minimap, node palette, drag/connect editing, and inline configuration.

![IstraFlow workflow designer](docs/screenshots/designer-1920x1080.png)

### Request submission and tracking

Request forms are generated from the workflow's Form node. Computed monetary fields use exact decimal arithmetic, and the detail view exposes the complete execution timeline.

![IstraFlow request form](docs/screenshots/new-request-form.png)

### Role-filtered approval inbox

Approvers see only work targeted at their selected persona's role, together with form data, prior decisions, and required rejection explanations.

![IstraFlow approval inbox](docs/screenshots/inbox-finance-detail.png)

<details>
<summary>Responsive mobile designer</summary>

![IstraFlow responsive designer](docs/screenshots/verification/responsive-designer-390.png)

</details>

## Key features

- **Visual workflow designer** — add, drag, connect, select, and delete Start, Form, Condition, Approval, and End nodes on a React Flow canvas.
- **Inline node configuration** — configure form fields, computed fields, condition rules, branch labels, approval roles, and node labels without leaving the canvas.
- **Workflow validation** — structural and configuration errors are surfaced in the designer, node panel, and request submission flow; invalid workflows cannot create requests.
- **Conditional execution engine** — numeric/text condition routing, deterministic branch selection, sequential approvals, terminal rejection, terminal failure states, and a transition cap for loop protection.
- **Exact monetary calculations** — computed totals use integer minor-unit arithmetic rather than floating-point approximation.
- **Persona-filtered inbox** — the demo persona switcher simulates role-based work queues for Requester, Manager, and Finance Manager perspectives.
- **Decision audit trail** — approval and rejection events record actor, comment, timestamp, and workflow position in an append-only execution history.
- **Workflow snapshot isolation** — each execution deep-freezes the workflow graph as it existed at submission time, so designer edits never corrupt in-flight requests.
- **Durable browser persistence** — versioned `localStorage` envelope, hydration guards, revision-guarded writes, cross-tab synchronization, degraded-write surfacing, and orphaned-payload backup before reseeding.
- **Responsive, accessible dark UI** — premium dark SaaS design system, keyboard interactions, focus management, reduced-motion support, mobile navigation, and polished empty states.

## Installation and usage

### Prerequisites

- Node.js compatible with the project's Vite/Vitest engine ranges: `^22.12.0`, `^24.0.0`, or `>=26.0.0`
- npm
- System Chrome or Edge (only for browser verification scripts; the app itself runs in any modern browser)

### Run locally

```bash
git clone https://github.com/atsymuzaffer/IstraFlow.git
cd IstraFlow
npm install
npm run dev
```

Open <http://localhost:5173>.

### Production build

```bash
npm run build
npm run preview
```

### Reset demo data

The application stores demo state in browser `localStorage`. To return to the deterministic seed state, open the browser console on the application origin and run:

```js
localStorage.clear()
```

Then refresh the page. Payloads that cannot be hydrated are copied to `istraflow:state:orphaned-backup` before reseeding rather than being silently destroyed.

## Demo personas

The personas are fictional demo identities, not real user accounts.

| Persona | Role | Demo purpose |
| --- | --- | --- |
| Mert Aydın | Requester | Creates purchase requests and tracks their status |
| Elif Şahin | Manager | Handles the first approval step |
| Zeynep Kaya | Finance Manager | Handles the second approval step for high-value requests |

Decision authorization is enforced by the engine according to the selected persona's role. Cross-persona visibility of the Requests list is an intentional MVP demo simplification documented in [ADR 0003](docs/adr/0003-persona-visibility-and-comment-semantics.md).

## Architecture

```mermaid
flowchart LR
  subgraph UI["React adapter layer"]
    Shell["App shell<br/>navigation + persona switcher"]
    Designer["DesignerView<br/>React Flow adapter"]
    Requests["RequestsView"]
    Inbox["InboxView"]
  end

  subgraph ClientState["UI-only client state"]
    UIStore["Zustand store<br/>view, persona, selections"]
    DomainBinding["useDomainState<br/>service subscription"]
  end

  subgraph Domain["Framework-free domain layer"]
    Service["WorkflowService<br/>deep module + persistence seam"]
    Engine["Execution engine<br/>validation + routing + history"]
    Seed["Seed data<br/>workflow, roles, personas"]
  end

  Storage[("Browser localStorage<br/>versioned envelope")]

  Shell --> UIStore
  Designer --> Service
  Requests --> Service
  Inbox --> Service
  Service --> Engine
  Seed --> Service
  Service --> Storage
  Service --> DomainBinding
  DomainBinding --> Designer
  DomainBinding --> Requests
  DomainBinding --> Inbox
```

The central architectural rule is that `src/domain/` is framework-free. React components render read models and dispatch intents; they do not own workflow rules. `WorkflowService` is the deep module and testable seam, while the execution engine contains pure validation, routing, state-transition, and history semantics.

Key structural consequences:

- the same validation output feeds the designer, node configuration panel, and submission blocker;
- runtime executions are isolated from later designer edits through immutable workflow snapshots;
- a real backend can later replace the local service implementation without rewriting the views;
- cross-tab persistence is a service concern rather than a React concern.

See [docs/architecture.md](docs/architecture.md) for the detailed module map and design decisions.

## Workflow execution model

```mermaid
flowchart LR
  StartNode([Start]) --> Form["Purchase request form<br/>product, quantity, unit price, total, description"]
  Form --> Condition{"total ≥ ₺10,000?"}

  Condition -- otherwise below threshold --> ManagerLow["Manager approval"]
  ManagerLow --> EndNode([End / approved])

  Condition -- match at or above threshold --> ManagerHigh["Manager approval"]
  ManagerHigh --> Finance["Finance Manager approval"]
  Finance --> EndNode

  ManagerLow -. reject with required explanation .-> RejectedNode([Rejected / terminal])
  ManagerHigh -. reject with required explanation .-> RejectedNode
  Finance -. reject with required explanation .-> RejectedNode
```

Execution semantics are defined in the domain layer:

- reaching End completes the execution and marks the request `approved`;
- rejection is terminal and marks the request `rejected`;
- a condition with no matching branch and no fallback fails the execution rather than hanging it;
- cycles may be drawn, but the transition cap prevents infinite execution;
- invalid workflows are refused before execution starts;
- failed executions cannot receive approval or rejection decisions.

## Technology stack

| Area | Technology | Version / role |
| --- | --- | --- |
| Application framework | React | 19.3.1 |
| Language | TypeScript | 5.9.3, strict configuration |
| Build tool | Vite | 8.4.2 |
| Canvas | `@xyflow/react` (React Flow) | 13.1.0 |
| Styling | Tailwind CSS | 4.3.5, token-driven dark theme |
| UI state | Zustand | 5.1.0, view/persona/selection state only |
| Animation | Motion | 15.0.2, restrained state-change motion |
| Icons | Lucide React | 1.91.0 |
| Typography | Geist Sans via Fontsource | 5.3.1, self-hosted through npm |
| Unit/domain tests | Vitest | 5.1.2 |
| Browser verification | playwright-core | 1.66.1, using system Chrome/Edge |
| Linting | ESLint + typescript-eslint | ESLint 10.17.0 |
| Persistence | Browser `localStorage` | versioned JSON envelope |

## Testing methodology

IstraFlow uses two complementary verification layers.

### 1. Domain and unit tests

The pre-agreed test seam is the framework-free workflow service API. Tests assert external behavior — validation, routing, approval decisions, history events, persistence, snapshot isolation, graph editing, and failure semantics — rather than implementation details.

```bash
npm run test
```

Current result: **107 tests passing across 3 test files, plus 4 server tests**.

Additional static verification:

```bash
npm run typecheck
npm run lint
npm run build
```

`npm run build` passes with two documented non-blocking warnings: the canvas-heavy main bundle is 587.23 kB minified (186.77 kB gzip), above the default 500 kB reporter threshold, and Rolldown reports that the `"use no memo"` module directive in `react-compiler-runtime` may not be preserved when bundling. No architectural workaround was introduced for v1.0.0; bundle splitting remains future optimization scope.

### 2. Browser verification matrix

Interactive behavior is verified in a real system browser with `playwright-core`. The scripts assert DOM state, geometry, localStorage contents, keyboard behavior, responsive behavior, cross-tab synchronization, and console-error absence.

```bash
node scripts/verify-ui.mjs
node scripts/verify-designer.mjs
node scripts/verify-config.mjs
node scripts/verify-validation.mjs
node scripts/verify-requests.mjs
node scripts/verify-inbox.mjs
node scripts/verify-history.mjs
npm run verify:e2e
```

The end-to-end script is the spec acceptance matrix. Current result: **63 checks passing, 0 failed, 0 console errors**. Screenshot evidence is committed under [docs/screenshots/](docs/screenshots/).

## AI-assisted development methodology

IstraFlow was developed with a structured, specification-first agent workflow rather than ad hoc prompting:

```text
/grill-with-docs → /to-spec → /to-tickets → /vikunja-workflow → /retro
```

1. Product discovery and domain language were captured in `GLOSSARY.md`, ADRs, and the MVP specification.
2. The approved spec was split into seven vertical implementation tickets.
3. Each ticket was implemented on a dedicated branch against explicit acceptance criteria.
4. Domain behavior was built test-first at the workflow-service seam.
5. Every ticket received independent two-axis review: documented standards and specification conformance.
6. Browser verification scripts provided repeatable evidence for visual and interaction behavior.
7. A project-wide hardening review fixed persistence, accessibility, validation, copy, and review-script weaknesses before release preparation.
8. Human approval gates were preserved: ticket completion, merges, MVP acceptance, and release publication require explicit author approval.

Useful records:

- [MVP specification](docs/specs/istraflow-mvp-spec.md)
- [Architecture decision records](docs/adr/)
- [Final review report](docs/final-review-report.md)
- [MVP retrospective](docs/retrospective.md)
- [Development workflow](docs/agents/development-workflow.md)

## Matt Pocock skills

The repository uses twelve engineering skills from [mattpocock/skills](https://github.com/mattpocock/skills), pinned in [skills-lock.json](skills-lock.json) at commit `6634aff3416b6cd9cc6ac825ab68349096ff35eb`:

- `setup-matt-pocock-skills`
- `grill-with-docs`
- `to-spec`
- `to-tickets`
- `implement`
- `tdd`
- `code-review`
- `retro`
- `domain-modeling`
- `codebase-design`
- `grilling`
- `writing-for-agents`

These skills are MIT-licensed, and their license files are vendored with the skill copies under `.devin/skills/`.

The repository also uses `frontend-design` from [anthropics/skills](https://github.com/anthropics/skills), pinned at commit `c82f95bc9d46711013adb11f692bcd915f559ce0` and Apache-2.0 licensed. `istraflow-ui` and `vikunja-workflow` are project-specific skills maintained in this repository.

## Vikunja MCP workflow

Vikunja is the issue tracker used during development, accessed through a locally configured Model Context Protocol (MCP) server. The public repository documents the workflow but does not carry private instance hostnames, board configuration IDs, tokens, or credentials; those values are resolved from the local MCP configuration at runtime.

The tracker workflow is board-first:

1. resolve and read the current Vikunja board before selecting work;
2. choose exactly one unblocked implementation ticket;
3. create a dedicated `ticket/<id>-<slug>` branch;
4. implement, test, review, and report evidence on the ticket;
5. move the ticket to review while preserving human approval gates for completion and merge.

Detailed conventions live in [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) and [.devin/skills/vikunja-workflow/SKILL.md](.devin/skills/vikunja-workflow/SKILL.md).

## Project limitations

IstraFlow v1.0.0 is a complete MVP demo slice, not a production BPM platform.

- **Frontend-only:** no backend API, database, authentication, authorization server, or server-side audit storage.
- **Simulated identity:** personas are demo role switchers, not authenticated users; request ownership and real RBAC are future scope.
- **Browser-local data:** data belongs to one browser origin and storage quota; it is not synchronized across devices.
- **No migration framework:** storage-version changes reseed with an orphaned backup rather than migrate domain data.
- **Single workflow UI:** the domain model can hold collections, but the MVP ships one seeded workflow and no multi-workflow management interface.
- **No workflow versioning UI:** snapshot isolation protects in-flight executions, but user-facing workflow versions are not implemented.
- **No resubmission flow:** rejection is terminal in the MVP.
- **No BPMN interoperability:** the node model is product-specific and does not import/export BPMN.
- **Turkish UI only:** there is no runtime internationalization framework.
- **Static demo hosting only:** the Vercel deployment serves the frontend build; there is still no backend infrastructure or server-side persistence.

## Future roadmap

The roadmap is intentionally aligned with the existing service seam rather than a rewrite:

1. **Real backend API** — replace the local persistence implementation behind the same domain-facing service contract. The full-product stack is not final; ASP.NET Core, EF Core, and PostgreSQL were discussed as candidate direction during discovery.
2. **Authentication and authorization** — replace personas with authenticated users, first-class request ownership, role assignments, and data-access authorization.
3. **Durable persistence and migrations** — server-side storage, concurrency control, audit retention, and schema migrations.
4. **Workflow management** — multiple workflows, lifecycle states, versioning UI, duplication, and archival.
5. **Request operations** — resubmission, cancellation, delegation, escalation, comments, and attachments.
6. **Operational insight** — dashboards, SLA indicators, approval bottleneck analytics, and audit search.
7. **Notifications** — email or in-app notification delivery for pending approvals and terminal decisions.
8. **Delivery infrastructure** — CI, deployment environments, automated release checks, and broader browser/device coverage.
9. **Internationalization** — keep Turkish as the product voice while making UI copy localizable.

## Repository map

```text
src/
  domain/       framework-free execution, validation, service, seed, tests
  views/        Designer, Requests, and Inbox views
  components/   shell, designer, request, inbox, brand, and UI components
  state/        Zustand UI state and service bindings
  lib/          formatting, labels, read-model helpers
scripts/        browser verification and screenshot evidence scripts
docs/
  specs/        approved MVP specification
  adr/          architecture decision records
  agents/       AI-agent workflow and tracker conventions
  design/       design preview and brand assets
  screenshots/  verification evidence
.devin/skills/  pinned and project-specific agent skills
```

## License

IstraFlow is released under the [MIT License](LICENSE).

Copyright (c) 2026 Muzaffer Atasoy.

Most third-party npm dependencies are installed through `package-lock.json` rather than vendored. Direct runtime and development dependencies use MIT, ISC, Apache-2.0, or OFL-1.1. The locked transitive tree additionally includes 0BSD, BlueOak-1.0.0, BSD-2-Clause, BSD-3-Clause, CC-BY-4.0, and MPL-2.0; no GPL, LGPL, AGPL, or unknown-license entries were identified in package metadata. The static design preview vendors unmodified Geist Sans WOFF2 files together with their OFL-1.1 license text under `docs/design/assets/fonts/`. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the inventory. Vendored third-party agent skills retain their own license files under `.devin/skills/`.

## Author

**Muzaffer Atasoy**

IstraFlow was designed, directed, reviewed, and approved by the author with AI-assisted implementation support.
