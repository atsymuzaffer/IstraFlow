# Phase 1 — Discovery Report

**Project:** IstraFlow — visual BPM / approval workflow platform
**Date:** 2026-12-20
**Method:** `/grill-with-docs` interview (Q1–Q6)
**Status:** Discovery complete — §6.1 resolved via Option C (timeboxed spec-first); ready for `/to-spec`

## 1. Product vision (confirmed)

A lightweight visual business process management and approval workflow platform: users design processes on a canvas, submit business requests, and track execution. Bootcamp graduation project; single developer working with an AI coding agent; bar is portfolio quality plus a reliable live demo.

## 2. Confirmed decisions (Q1–Q6)

| # | Area | Outcome |
|---|------|---------|
| Q1 | Delivery constraint | 1.5-hour bootcamp delivery window; solo developer + AI agent (assumed from brief — team size never explicitly confirmed) |
| Q2 | Deliverable meaning | Working application at time-box end; no external judging rubric |
| Q3 | Requirements | None mandatory; the full product is to be built on top of the demo later |
| Q4 | Demo scenario | Purchase-approval golden path (below) |
| Q5 | Roles without auth | Persona switcher: Requester / Manager / Finance Manager |
| Q6 | Scope | MVP and cut list approved; seven-step build plan kept as proposal |
| — | Delivery strategy | Option C — timeboxed spec-first: methodology preserved inside the 1.5h window (§3) |

### Demo golden path (Q4 — approved)

1. Designer opens with a seeded **Purchase Approval** workflow: `Start → Form → Condition → Approval → Approval → End`
2. **Condition:** amount < ₺10,000 → single approval (Manager); ≥ ₺10,000 → Manager then Finance Manager
3. New **Request** form: product, quantity, unit price, total, description → submit
4. **Inbox:** pending approvals filtered by selected persona role; approve + comment → advances or completes
5. **Request tracking:** status badge + step-by-step **Execution History** timeline
6. Reject → terminal **Rejected** state, visible in history
7. Designer stays minimally interactive (drag/connect) to prove a live canvas

Sub-decisions: two approval levels; threshold ₺10,000; rejection is terminal (no resubmit); designer interactive but secondary to the request flow in the demo.

## 3. MVP scope (demo slice) — APPROVED, timeboxed

**Delivery strategy (Option C):** the spec-first pipeline is preserved inside the 1.5-hour window — a concise, actionable spec; approximately 5–7 meaningful implementation tickets using vertical slices; clear measurable acceptance criteria; all work tracked through Vikunja; no retroactive tickets. If time runs short, remaining scope is reported and reduced per the priorities below — workflow stages are never silently skipped. A working end-to-end demonstration outranks visual polish.

Platform baseline for all tiers: Vite + React + TypeScript SPA, Tailwind CSS dark theme (tokens in §4), React Flow, Zustand, Geist Sans, Lucide icons, Motion.

### P0 — Must have

- Application shell and navigation
- Persona switcher
- Seeded purchase approval workflow
- Functional visual workflow designer (incl. basic node configuration)
- Request submission
- Conditional execution engine
- Approval and rejection
- Execution history
- LocalStorage persistence

### P1 — Should have

- Node configuration panel enhancements
- Advanced validation feedback
- Mini-map
- Responsive layout refinements
- Polished empty states

### P2 — Nice to have

- Advanced animations
- Additional micro-interactions
- Non-essential visual enhancements

### Explicitly cut — deferred to the full product

Authentication / ASP.NET Core Identity, ASP.NET Core backend, EF Core, PostgreSQL, REST API, Docker Compose, GitHub Actions CI, email notifications, real persistence, resubmit flow, workflow versioning, multi-workflow management, dashboard analytics, xUnit/Vitest/Playwright suites, deployment pipeline.

## 4. UI/UX direction (confirmed)

- Premium dark SaaS; Linear-grade interaction quality; Figma-grade canvas experience; Vercel-grade typography and spacing; distinctive IstraFlow brand identity; explicitly avoid generic AI-generated dashboard aesthetics
- **Tokens:** background `#09090B`, sidebar `#101012`, surface `#18181B`, border `#27272A`, primary accent `#6366F1`; typography Geist Sans; icons Lucide React; animations Motion
- **Status colors:** pending amber, approved emerald, rejected rose
- **Designer is the visual centerpiece** of the application

## 5. Domain model

`GLOSSARY.md` created at repo root with 11 terms: Workflow, Node, Form, Condition, Request, Execution, Approval, Role, Persona, Inbox, Execution History.
`docs/adr/0001-frontend-only-demo-slice.md` records the frontend-only slice decision and rejected alternatives.

## 6. Unresolved decisions

1. ~~BLOCKER — delivery timeline contradiction~~ **RESOLVED — Option C (timeboxed spec-first).** The 1.5-hour window stands as the target; the spec-first methodology is preserved inside it via a concise spec, ~5–7 vertical-slice tickets, and P0/P1/P2 priorities. Scope is not expanded — no backend, authentication, database, or additional infrastructure.
2. **Full-stack stack unconfirmed** — deferred to the full-product spec; not blocking the demo spec (frontend stack is confirmed by §3 baseline and §4 tokens).
3. **Real-product roles/users.** Demo personas are stand-ins; the actual RBAC model is undecided.
4. **Deployment target** for the full product.
5. **Deferred-feature timing** — versioning, notifications, resubmit: no decisions needed yet; revisit in the full-product spec.

## 7. Readiness for `/to-spec`

Ready. `/to-spec` should cover the demo slice only: §2 golden path, §3 P0/P1/P2 scope, §4 UI/UX direction, producing a concise spec and ~5–7 vertical-slice tickets per Option C. Full-product questions (§6.2–6.4) are explicitly out of scope for this spec and are revisited when the demo is complete.
