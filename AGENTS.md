# AGENTS.md

IstraFlow — a visual workflow automation and approval management platform for business processes.

**Status** — Standalone browser demo and self-hosted team pilot. Read [the setup guide](docs/team.md) for the Node 24 server and SQLite workspace. The [original MVP specification](docs/specs/istraflow-mvp-spec.md) describes the demo. Both modes share the React UI and domain model. Verify team changes with `npm run team:build` and `npm run verify:team`.

## Communication rules

- Communicate with the user in **Turkish**.
- Write source code, technical documentation, and commit messages in **English**.
- Use **conventional commits**.
- Do not make major architectural decisions without discussing them during the specification phase.

## Methodology

Specification-first, skill-driven development. The pipeline is `/grill-with-docs` → `/to-spec` → `/to-tickets` → per-ticket `/vikunja-workflow`. Full details: `docs/agents/development-workflow.md`.

The original private development board is not part of this public snapshot. Vikunja and MCP documents are preserved as methodology artifacts; they apply only when a maintainer explicitly configures a local Vikunja MCP server and are not required to run, test, or inspect the application.

## Agent skills

### Issue tracker

No tracker hostname, board ID, token, or credential is stored in this repository. If the Vikunja workflow is intentionally reused, resolve project, view, and bucket IDs through the local MCP server at runtime and keep those values out of tracked files. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical triage roles map to Vikunja labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `GLOSSARY.md` plus `docs/adr/`, created lazily by `/domain-modeling`. See `docs/agents/domain.md`.

### Ticket workflow

The `vikunja-workflow` skill (`.devin/skills/vikunja-workflow/`) is preserved as a reusable workflow artifact. Use it only when a Vikunja tracker is explicitly configured. Never mark tickets Done or merge to `main` without explicit user approval.

### UI/UX design

`DESIGN.md` at the repo root is the visual source of truth (tokens, type, layout, node specs, motion). All frontend work must follow the `istraflow-ui` skill (`.devin/skills/istraflow-ui/`). Static design preview: `docs/design/preview.html`; brand assets: `docs/design/assets/`.

## Agent configuration files

- `skills-lock.json` — pinned source commits for all installed skills.
- `.devin/skills/` — installed skills (see `skills-lock.json` for provenance).

## Verification commands

- `npm run test` — Vitest domain/unit suite
- `npm run typecheck` — `tsc -b`
- `npm run lint` — ESLint
- `npm run build` — production build
- Browser verification scripts (dev server on `:5173` or pass a base URL): `node scripts/verify-ui.mjs`, `verify-designer.mjs`, `verify-config.mjs`, `verify-validation.mjs`, `verify-requests.mjs`, `verify-inbox.mjs`, `verify-history.mjs`, `verify-e2e.mjs` (the acceptance matrix; also `npm run verify:e2e`)

**Windows pitfall:** edit source files containing Turkish characters only with UTF-8-safe editing tools — shell redirection corrupts them.
