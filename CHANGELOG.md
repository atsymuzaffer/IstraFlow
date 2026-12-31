# Changelog

All notable changes to IstraFlow are documented in this file. The project uses conventional commits during development and semantic versioning for public releases.

## Unreleased

- Transfer [process packages](docs/team.md#process-packages) between Team installations with explicit role and resource mapping before draft creation.
- Review [incoming email drafts](docs/team.md#incoming-email-review) in the Team work center with duplicate protection and authenticated submission (schema 13).
- Send approved single-item purchases to a [configured ERP receiver](docs/team.md#erp-purchase-order-pilot) with a durable request key and order reference (Team schema 12).
- Add optional [Microsoft Entra sign-in](docs/team.md#microsoft-entra-sign-in) for mapped team accounts with an allowed group.
- Add English form, column and decision captions with preview and fallback to the original wording.
- View pending work in a personal Kanban board or deadline calendar and claim eligible shared tasks by dragging or using the keyboard.
- Capture barcodes, QR codes, handwritten marks and PDF or image attachments on team forms.
- Design custom child tables and printable A4 layouts with saved request snapshots.
- Bind runtime SQL report parameters and export two-axis pivot tables with totals.
- Upgrade the team database to [schema 11](docs/team.md#form-capture-documents-and-pivot-reports) for form attachments.

- Align and duplicate workflow steps, undo saved edits and rehearse alternative routes.
- Schedule process starts and send selected fields to approved REST and webhook destinations.
- Manage the staff hierarchy, permission matrix and leave coverage for assigned approvals.
- Save personal dashboards, group approved SQL data and download Excel or PDF reports.
- Upgrade the team database to schema 10. See [the upgrade and operations guide](docs/team.md#studio-tools-and-team-operations).

- Configure role-based form and table access, form events, row checks and personal activity history.
- Add custom approval actions, typed variables, saved SQL reads and multi-way decisions.
- Launch connected requests in parallel, track their progress and wait for required branches before writing to an external system.

See the [connected processes walkthrough](docs/team.md#connected-processes-in-the-team-pilot) for the team pilot.

## [1.1.0] - 2026-12-27

IstraFlow now includes a self-hosted team pilot alongside the standalone browser demo.

- Design responsive forms with group editing, phone and tablet previews, masked codes, date ranges, formulas and data grids.
- Publish workflow versions and route work through parallel approvals, quorum rules, corrections, timers and notifications.
- Manage accounts and permissions, review decision history and track workloads in company reports.
- Use server-managed SQL lookups and parameterized writes with a review path for failed operations.

### Getting started

Use Node 24 and follow the [team setup guide](https://github.com/atsymuzaffer/IstraFlow/blob/v1.1.0/docs/team.md). The [hosted demo](https://istraflow.vercel.app/) continues to use local sample data. Team mode starts with a separate SQLite database and requires account provisioning.

### Upgrade notes

Back up existing pilot databases before upgrading. Keep the single-workspace pilot private. Test SQL connections and mail delivery in your own staging environment before enabling either integration.

## [1.0.0] - 2026-12-21

Initial release of the IstraFlow MVP demo slice: a frontend-only visual workflow automation and approval management application running entirely in the browser.

### Added

- Premium dark application shell with responsive navigation, view header, persona switcher, and Turkish product copy.
- Visual workflow designer built on React Flow:
  - Start, Form, Condition, Approval, and End node types;
  - node palette, drag repositioning, edge creation, selection, keyboard deletion, minimap, and zoom controls;
  - inline configuration for form fields, computed fields, condition rules, branch labels, approval roles, and node labels;
  - live workflow validation with severity-aware designer and configuration feedback.
- Framework-free workflow domain layer:
  - workflow validation as a single source of truth across designer, configuration, and submission;
  - request submission and execution state machine;
  - condition routing with labeled match and fallback branches;
  - sequential approval steps and terminal rejection;
  - terminal failure semantics for unmatched conditions and transition-cap violations;
  - exact monetary arithmetic using integer minor units;
  - immutable workflow snapshots for in-flight executions.
- Purchase approval demo workflow (`Satın Alma Onay Akışı`) with a ₺10.000 routing threshold.
- Request creation, list, detail, filtering, success feedback, and validation-backed generated forms.
- Persona-filtered approval inbox:
  - fictional Requester, Manager, and Finance Manager personas;
  - role-targeted pending approvals;
  - optional approval comments;
  - required rejection explanations at both UI and engine level.
- Append-only execution history timeline with actors, comments, workflow positions, and timestamps.
- Browser persistence hardening:
  - versioned `localStorage` envelope;
  - deep hydration guards with safe reseed behavior;
  - revision-guarded writes;
  - cross-tab synchronization;
  - degraded-write warning;
  - orphaned-payload backup before reseeding.
- Responsive and accessible UI polish:
  - mobile navigation and list/detail flows;
  - polished empty states;
  - focus management and keyboard interactions;
  - reduced-motion support;
  - touch-target and contrast improvements.
- Comprehensive documentation set covering the MVP specification, architecture, domain glossary, ADRs, demo guide, final review report, retrospective, and agent workflow.
- MIT project license with preserved third-party license and attribution inventory.
- Locally vendored Geist Sans assets for the static design preview, removing the preview's runtime dependency on a third-party font CDN.

### Fixed

Pre-release review and hardening resolved the following classes of issues before v1.0.0:

- malformed persisted payloads could crash hydration instead of safely reseeding;
- cross-tab writes could silently overwrite newer state;
- persistence write failures were not visible to users;
- persona switcher and configuration-panel focus behavior regressed keyboard flows;
- validation severity was not always perceivable without color;
- duplicate condition branch kinds and duplicate form-field keys were insufficiently rejected;
- approval comments were not consistently normalized across sequential decisions;
- rejection copy and blank-comment enforcement were inconsistent;
- browser verification contained tautological assertions that could pass without exercising the intended behavior.

### Security

- Expanded `.gitignore` coverage for credential files, local secret stores, certificates/keys, test artifacts, caches, editor files, and temporary files.
- Established a public-repository boundary for tracker connection details; runtime MCP configuration is resolved locally instead of being carried in public-facing docs.
- Completed a pre-publication credential and privacy review of the release content. No high-confidence API keys, access tokens, private keys, MCP credentials, `.env` files, URI userinfo, local user paths, or internal IP addresses were found in the public snapshot.
- `npm audit` reported zero known vulnerabilities across the locked dependency tree at release-preparation time.

### Verification

Release-preparation verification results:

- `npm run test` — 106 tests passing across 2 files;
- `npm run verify:e2e` — 63 browser acceptance checks passing, 0 failures, 0 console errors;
- `npm run typecheck`, `npm run lint`, and `npm run build` — passing. The production build emits two documented non-blocking warnings: the canvas-heavy main bundle is 587.23 kB minified (186.77 kB gzip), above the default 500 kB reporter threshold, and Rolldown reports that the `"use no memo"` module directive in `react-compiler-runtime` may not be preserved when bundling.

### Known limitations

- Frontend-only demo slice: no backend, authentication, database, server-side audit trail, or deployment pipeline.
- Personas simulate roles but do not provide real identity, ownership, or data-access authorization.
- Data is browser-local and storage-version changes reseed rather than migrate.
- MVP ships one seeded workflow and no multi-workflow management, workflow versioning UI, resubmission flow, BPMN interoperability, notifications, dashboards, or runtime internationalization.
