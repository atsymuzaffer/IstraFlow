# IstraFlow Design System

Visual source of truth for all IstraFlow UI work. Implementation skills (`istraflow-ui`) must follow this document; deviations require an explicit design decision recorded here first.

**Product:** IstraFlow — visual business process management and approval workflow platform. Tagline: *Make work flow.*
**Audience:** business users designing and running approval processes; demo viewers evaluating craft.
**Character:** precision, clarity, control, intelligent automation. Premium dark SaaS — Linear-grade density, Figma-grade canvas, Vercel-grade typography discipline.

---

## 1. Brand identity

The brand idea is **flow made visible**: work moves through nodes along edges, and the product's job is to make that movement legible. Every visual decision serves that idea.

- **Mark:** three nodes on a single S-curve — a path, not a loop. Reads as "flow" at 16px; deliberately *not* an infinity symbol, arrow, or gradient orb.
- **Wordmark:** `Istra` in foreground, `Flow` in primary accent — the name's meaning is split across the two tones.
- **Voice:** plain verbs, sentence case, conversational Turkish in UI copy. Buttons say exactly what happens ("Talebi Onayla", not "Gönder"). Errors state what happened and how to fix it; they never apologize.
- **Assets:** `docs/design/assets/istraflow-logo.svg` (lockup, dark backgrounds), `docs/design/assets/istraflow-icon.svg` (app tile), `docs/design/assets/istraflow-readme-banner.svg` (documentation-only repository header). Inline SVG only — no raster, no icon-font, no external fetches.

## 2. Color system

### Base palette (fixed by brief — do not substitute)

| Token | Hex | Role |
|---|---|---|
| `--bg` | `#09090B` | Application background, canvas |
| `--bg-sidebar` | `#101012` | Sidebar, recessed regions |
| `--surface` | `#18181B` | Cards, panels, nodes, inputs |
| `--border` | `#27272A` | All structural borders |
| `--border-hover` | `#4B4B55` | Hover-state border for nodes and canvas objects |
| `--accent` | `#6366F1` | Primary actions, active states, focus, brand |

### Foreground ramp

| Token | Hex | Use |
|---|---|---|
| `--fg-1` | `#FAFAFA` | Primary text, active nav |
| `--fg-2` | `#A1A1AA` | Secondary text, descriptions, **all readable metadata** (AA-safe on surfaces) |
| `--fg-3` | `#71717A` | Faintest hints, placeholders, decorative marks only — never body or metadata text |
| `--fg-4` | `#52525B` | Disabled, faintest hints |

Contrast: `--fg-1`/`--bg` ≈ 17:1, `--fg-2`/`--surface` ≈ 7:1 — all text pairs pass WCAG AA comfortably.

### Semantic colors (shared with node accents — one palette, two jobs)

| Token | Hex | Meaning |
|---|---|---|
| `--pending` | `#F59E0B` | Awaiting a decision / Condition node |
| `--approved` | `#10B981` | Approved / completed / Start node |
| `--rejected` | `#F43F5E` | Rejected / destructive / failed execution (system error) / End node |
| `--running` | `#6366F1` | Execution in progress — reuses the accent token; reserved for live state only |

Tinted backgrounds use the semantic color at **12% alpha** (e.g. `rgba(245,158,11,.12)`); text and icons use the full value.

### Workflow node accents (brief-fixed)

| Node type | Accent | Usage |
|---|---|---|
| Start | `#10B981` | Icon chip, handle ring |
| Form | `#3B82F6` | Icon chip, handle ring |
| Condition | `#F59E0B` | Icon chip, handle ring, branch labels |
| Approval | `#8B5CF6` | Icon chip, handle ring |
| End | `#F43F5E` | Icon chip, handle ring |

Node accents appear **only** on: the 20px icon chip, edge handles, branch labels, and small type labels. Never as large fills, backgrounds, or decorative washes.

### Canvas-specific

- **Dot grid:** `radial-gradient` dots, `--border` at ~55% strength, 24px spacing, on `--bg`.
- **Edge (default):** `#52525B`, 1.75px, small filled arrowhead marker at the target end — direction must always be readable.
- **Edge (active/live path):** `--accent`, 2px, animated dash — see Motion.
- **Edge (branch label):** `--surface` pill, `--border` outline, `--fg-2` 11px text.

### Usage rules

- Accent `#6366F1` is rationed: primary buttons, active nav item, focus rings, selected-node ring, live execution path. If everything is accent, nothing is.
- No gradients except the logo mark's optional two-stop accent (flat is preferred; gradients are not a surface treatment).
- No pure `#000` or `#FFF`; the ramp above is the whole vocabulary.

## 3. Typography

**Family:** Geist Sans only — one family, hierarchy through size/weight/color. Load via `fontsource` or self-hosted; fallback stack `system-ui, -apple-system, "Segoe UI", sans-serif`.

| Role | Size / line-height | Weight | Tracking | Use |
|---|---|---|---|---|
| `display` | 24 / 32 | 600 | -0.02em | Rare: view-level hero numbers only |
| `heading` | 20 / 28 | 600 | -0.015em | Page/view titles |
| `title` | 16 / 24 | 600 | -0.01em | Panel titles, node titles, card headers |
| `ui` | 14 / 20 | 400–500 | 0 | Inputs, buttons, list primary text |
| `body` | 13 / 20 | 400 | 0 | **App default** — dense UI text |
| `label` | 12 / 16 | 500 | 0 | Field labels, metadata, badges |
| `micro` | 11 / 14 | 500 | 0 | Node type labels, timestamps, hints |

Rules:

- Amounts and quantities use `font-variant-numeric: tabular-nums`.
- Currency format (tr-TR): `₺10.000` compact in lists/badges; `10.000,00 ₺` in detail fields.
- Sentence case everywhere. **No all-caps labels, no tracked-out eyebrows, no "WORD — fragment" meta strings, no middle-dot separators.** Metadata reads as plain muted text with spacing, e.g. `2 saat önce`.
- Prose (descriptions, comments) max ~75 characters per line.
- Weights available: 400, 500, 600. 700 only for the wordmark.

## 4. Spacing scale

4px base unit, implemented via the Tailwind spacing scale (`--spacing: 0.25rem`). Half-step utilities give **2px resolution** — spacing snaps to even pixels (`2 · 4 · 6 · 8 · 10 · 12 · 14 · 16 · 20 · 24 · 28 · 32 · 40 · 48 · 64`).

- **Region rhythm** — padding inside panels, separation between regions: prefer the coarse values `8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64`. Panels and cards: 16–24px padding. View-level separation: 24–32px.
- **Dense regions** (node interiors, list rows, badges, chips, nav items): half-steps allowed — 2–8px gaps, 8–12px padding.
- **Component dimensions** — sidebar 232px, config panel 320px, request list column 320px, node card 216px, control heights 28/32/36px — are component specs (§9–§11), not spacing values.
- Canvas is exempt — node positions are user-controlled.

## 5. Border radius

| Token | Value | Use |
|---|---|---|
| `--r-xs` | 4px | Tiny chips, dot indicators |
| `--r-sm` | 6px | Badges, pills, small buttons |
| `--r-md` | 8px | Buttons, inputs, selects, menu items |
| `--r-lg` | 12px | Cards, panels, modals, nodes' inner elements |
| `--r-xl` | 16px | Top-level overlays only (rare) |
| `--r-full` | 999px | Avatars, status dots, handles |

Node cards use **10px** (`--r-node`) — deliberate exception for canvas tactility. Condition nodes override with chamfered corners (see §10). Avoid uniform radius everywhere: hierarchy shows in radius choice.

## 6. Elevation and shadows

Dark UI elevates with **borders first, shadows second**.

| Level | Treatment | Use |
|---|---|---|
| Flat | `1px solid --border` on `--surface` | Cards, nodes, list rows, inputs |
| Raised | + `0 1px 2px rgba(0,0,0,.4)` | Hovered cards, active list rows |
| Floating | `0 8px 24px rgba(0,0,0,.5)` + `0 2px 8px rgba(0,0,0,.4)` | Config panel, dropdowns, toasts, modals |
| Canvas controls | `0 4px 16px rgba(0,0,0,.5)` | Zoom controls, floating rails |

Never stack multiple shadow levels or use light-colored glows. The selected node ring (`0 0 0 2px --accent`-equivalent border treatment) replaces shadow for selection.

## 7. Icon guidelines

- **Library:** Lucide React only. No other icon set, no emoji in UI.
- **Sizes:** 14px inline with `label`/`micro` text; 16px default in buttons/nav; 12px inside the 20px node card chip; 9px inside the 16px Start/End pill chip; 20px in empty states.
- **Stroke:** 1.5px at 16–20px, 2px at 14px; small node-chip icons use 2.2px at 12px and 2.4px at 9px to stay legible. Never fill icons except the logo mark.
- **Color:** inherits text color; node chips use the node accent. Icons are never decorative — if it doesn't aid scanning, cut it.
- **Node type icons:** Start `circle-dot`, Form `clipboard-list`, Condition `git-fork`, Approval `shield-check`, End `flag`.

## 8. Motion guidelines

**Principle: stillness by default; flow when something moves.** Motion answers state changes and live execution — never decoration.

| Interaction | Motion |
|---|---|
| Config panel open/close | 160ms ease-out, translateX(8px) + fade |
| Toasts, confirmations | 200ms ease-out, fade + 4px rise |
| List row hover | Background shift only, 100ms |
| Node drag | Direct manipulation, no transition |
| **Live execution path** | 1.5px accent dash, `stroke-dashoffset` animation, 1.4s linear infinite — **reserved exclusively for an in-flight Execution's path** |
| Page/view transitions | None (instant swap) |

- All motion disabled under `prefers-reduced-motion` (live path renders as static accent line).
- No scroll-jacking, no parallax, no ambient loops, no confetti. A completed approval gets a check state, not a celebration.

## 9. Layout standards

### App shell

```
┌──────────┬──────────────────────────────────────────────┐
│ sidebar  │ view header (48px)                           │
│ 232px    ├──────────────────────────────────────────────┤
│          │                                              │
│ logo     │              content                         │
│          │         (fluid, max ~1440px)                 │
│ nav      │                                              │
│          │                                              │
│ persona  │                                              │
└──────────┴──────────────────────────────────────────────┘
```

- **Sidebar** `--bg-sidebar`: logo lockup top, nav items (icon + 13px label, `--r-md` hover surface), persona switcher pinned bottom — repeat icon + avatar + name/role + chevron, with a "Demo personaları" micro label; it must read as a switchable control, not a static profile. Collapses to a 56px icon rail at 1024–1279px and to the bottom tab bar below 1024px (§13).
- **View header** 48px: view title (`title` role) left, view actions right. Hairline `--border` bottom.
- **Alignment:** left-aligned throughout. Numbers right-aligned only inside table columns. No centered app content except empty states.

### Per-view layouts

- **Designer:** canvas fills all space. Floating left node rail (48px, canvas controls style), right config panel overlays canvas (320px, does not push), zoom controls bottom-left, mini-map bottom-right (P1). The config panel anatomy is: node chip + title/type + close in the header; type-specific controls in a single scrollable body; a reserved validation/hint strip; and a footer with destructive node deletion left, ghost cancel, and primary apply. Form fields edit as compact surface cards; computed-field derivation appears as a non-editable hint. Condition branch rows pair the downstream path with a compact editable branch-key input.
- **Designer validation panel:** compact floating `--surface` card at bottom-left on desktop (top-left below 1024px), `--r-lg` + canvas-control shadow. It uses `label`-scale header copy and `micro` metadata because it is a dense canvas overlay, not a side panel; node-scoped rows navigate focus to the offending node.
- **Requests:** master–detail. List column 320px (`--bg-sidebar`), detail fluid with max-width ~880px for readability. "Yeni Talep" opens the creation form as a dedicated panel state, not a modal.
- **Inbox:** master–detail. Queue column 380px (`--bg-sidebar`), detail fluid. Pending items only; decided requests live under Requests.

## 10. Workflow node specifications

The designer canvas is the centerpiece — node design carries the brand.

### Shape grammar (meaningful silhouettes, not decoration)

| Type | Silhouette | Rationale |
|---|---|---|
| Start | Compact pill (~auto width, 32px tall) | Terminus — quiet, no config |
| End | Compact pill | Terminus — quiet, no config |
| Form | Card 216px | Work node — carries fields |
| Approval | Card 216px | Work node — carries role |
| Condition | Card 216px, **chamfered top-right + bottom-left corners** (10px cut) | Decision-point glyph — the only non-rectilinear node |

### Card anatomy (Form / Approval / Condition)

```
┌─────────────────────────────┐
│ [icon chip] TYPE LABEL   ⋮  │  ← 20px chip (accent @12% bg, accent icon), 11px type label in accent
│ Node title            ⋮     │  ← 14px/600 title, truncate 1 line
│ One-line config summary     │  ← 12px --fg-2 (e.g. "4 alan", "Yönetici")
│                       ○──── │  ← source handle right-center
└─────────────────────────────┘
        ○                    ← target handle left-center
```

- Background `--surface`, `1px --border`, `--r-node` 10px (chamfered on Condition via clip-path/SVG frame — clip the inner background only; border simulated with an SVG rect or `drop-shadow` trick, never a clipped border that disappears).
- **Pill anatomy (Start/End):** icon chip + label inline, `--r-full`, same border/surface, 32px height, ~min 120px.
- **Handles:** 8px circles, `--surface` fill, `1.5px --border`; on connect-hover scale to 12px with accent ring. Left = target, right = source.
- **Branch labels:** Condition outgoing edges show a `--surface` pill label at edge midpoint (`match` / `otherwise` semantics, Turkish copy like "10.000 ₺ ve üzeri" / "10.000 ₺ altı").
- **States:**
  - *Hover:* border → `--border-hover`, no lift.
  - *Selected:* `1.5px --accent` border + `0 0 0 3px rgba(99,102,241,.18)` ring; config panel opens. On the clipped Condition silhouette, the accent frame plus a restrained 5px accent drop-shadow replaces the rectangular ring.
  - *Invalid:* `--rejected` border + 12px warning icon in header; listed in validation panel.
  - *Warning:* `--pending` border + 12px warning icon in header; used only for non-blocking validation risk (for example a missing Condition fallback), never for decoration.
  - *Live path:* node + its incoming/outgoing edges take accent treatment with animated dash.
- **Palette rail:** left floating 48px rail — five icon buttons (node types), drag or click-to-add, tooltips on hover.

## 11. Component guidelines

- **Buttons:** `primary` = `--accent` bg, `#0B0B10`-near-black text (`#09090B`), `--r-md`, 13px/500; `secondary` = `--surface` + `--border`; `ghost` = transparent → `--surface` hover; `danger` = `--rejected` tint bg + `--rejected` text. Heights: 32px default, 28px compact, 36px prominent. One primary per view region.
- **Status badges:** `--r-sm` pill, 12% alpha semantic bg, full-color 12px/500 text, optional 6px dot. Pending amber / approved emerald / rejected rose. Failed executions ("Süreç Hatası") share the destructive rose — the text label always disambiguates from a human rejection.
- **Inputs:** `--surface` bg, `--border`, `--r-md`, 14px text, 32–36px height; focus = `--accent` 1.5px ring (offset 1px); error = `--rejected` ring + 12px message below in `--rejected`.
- **Lists/rows:** content-driven height (no fixed heights), 12px padding, 6px gap between rows, `--fg-2` hover → `--surface`; selected = accent left tick (2px) not full-row accent. Titles truncate with ellipsis; amounts and badges stay inside the row (`flex: none` on trailing items).
- **Timeline (Execution History):** vertical rail `--border`; event dots 8px in semantic/type color; content `body`+`label` mix; timestamps `--fg-3` `micro`. Chronological, oldest at top.
- **Empty states:** centered in available space — 20px icon at `--fg-4`, one `ui`-weight sentence saying what to do next, one CTA. Never decorative illustrations.
- **Toasts:** bottom-center floating panel, `--surface` + floating shadow, semantic icon, 4s auto-dismiss, action optional.

## 12. Accessibility

- All interactive elements keyboard reachable; visible focus = `--accent` ring on every control (never `outline: none` without replacement).
- Contrast: body text pairs pass AA; `--fg-3` reserved for non-essential metadata only.
- Status never conveyed by color alone — badges always carry text labels; node types carry icon + label.
- `prefers-reduced-motion` disables all animation including live-path dash.
- Touch targets ≥ 32px; canvas interactions must remain usable at 1280px width.

## 13. Responsive behavior

- **≥1280px:** full layout as spec'd.
- **1024–1279px:** sidebar collapses to 56px icon rail; config panel overlays at 300px.
- **<1024px:** sidebar becomes bottom tab bar or overlay drawer; config panel becomes full-width sheet; node rail becomes horizontal bottom strip on canvas. Requests/Inbox stack list→detail navigation.
- Canvas zoom controls and minimap remain reachable at all sizes; minimum usable canvas zoom 50%.

## 14. Design do's and don'ts

**Do**

- Let the canvas breathe — generous dot-grid space around nodes.
- Ration the accent; let semantic colors mean status.
- Keep density high but never cramped: 13px body, 8–12px gaps.
- Write copy that tells the user the next action.
- Show live state (execution path, pending badges) — that's the product's point.

**Don't**

- No gradients, glassmorphism, or glow effects on surfaces.
- No all-caps labels, tracked eyebrows, middle-dot meta strings, or `→` link suffixes.
- No identical card grids; vary radius and structure by role.
- No decorative animation; motion only for state and live execution.
- No marketing sections, hero banners, or oversized display type inside the app.
- No pure black/white; stay inside the token ramp.
- Don't let node accents leak into chrome (buttons, nav, panels) — they belong to nodes and status only.

## 15. Responsive form studio

The team studio uses a 12-track canvas with 12px gaps. Field widths snap to
3–12 tracks. A new row, tab or named section starts at the left guide.
Below 480px of available **form** width, fields stack in reading order by default. The
phone (360px), tablet (720px) and desktop (896px) preview frames are maximum
widths, constrained by the available workspace. The designer uses the same
tracks and shows a ruler above the cards. A selected card has an accent
border and a 32px keyboard-operable resize target at the right edge. A drag
previews width directly, without animation. Selection must also have a text
or icon cue. The toolbox and object list share one rail. Property controls
remain in a separate scrollable inspector on desktop.

## 16. Connection and form controls

Keep the handle circle at 8px. Give it a transparent 32px hit target at
normal zoom. While dragging an output over another card, highlight that
card's input with the accent focus ring. A labeled connection button opens a native dialog with standard
inputs and one primary action. Show existing destinations before replacement.
Below 1024px, place the connection button above the horizontal zoom strip on
the left. Keep the mini-map on the right, clear of the wrapping node rail.

Use compact, collapsible toolbox sections with 14px icons and 32px minimum
control heights. Keep the search field above the scrolling list.

Row templates use the same 12 tracks and accent focus rings as the canvas.
Tablet overrides apply at 480–767px of available form width. Below 480px
a field stacks unless the designer explicitly requests half width. Editor
cards represent the base layout when there is room. Use standard secondary
and selected states for choice buttons, tags and the rating editor.

## 17. Team editing and operations

Use compact secondary controls with icons and accessible names in the existing
workflow header. Rehearsal highlights the active step with an accent border
and a text counter. Management views use the current header, collapsible
sections, indented tree rows and scrollable tables. Use 12px gaps in a
two-column dashboard, stacking on narrow screens. Provide keyboard alternatives
for reordering. Keep external destinations and permission boundaries explicit.

## 18. Form capture and printable documents

Keep the existing 12-track form layout, toolbox icons and inspector controls.
Use a bordered surface for pointer capture with a 400 by 144 logical drawing
area, normalized to the control width. Use compact buttons for camera, file
and drawing actions. The print editor uses the existing two-pane dialog
pattern with a toolbar and keyboard alternatives to drag and drop. The page
preview and print output use dark ink on a light sheet, A4 by default with
a 14 mm margin, and a two-column grid that stacks on phones. Keep wide
pivot tables in a scrollable region. Show the source limit and clearly
identify totals.

## 19. Personal work views

Use compact pressed buttons for list, board and calendar. Stack four bordered
lanes on phones. Use the task card treatment, visible counts, a grip on
claimable cards and a keyboard claim action. Use a Monday-first calendar
with seven equal columns, accent selection, a today outline and textual
day totals. Keep the agenda beside the month on desktop and below on phones.

## 20. English captions

Group optional translations under a compact disclosure in the existing inspector.
Use ordinary labeled inputs, the source text as a fallback hint and the existing
12px secondary text treatment. Keep the original identifiers out of the translation controls.

## 21. Corporate sign-in

Present Microsoft sign-in as a full-width secondary button in the existing Team
login card when configured. Keep local credentials and language selection
available. Show a generic inline alert for failures. Provide the read-only
local identifier in the staff editor for matching accounts.

## 22. ERP purchase orders

Reuse the HTTP target selector. Show the fixed order fields as checked, locked
choices and explain missing fields inline. Use the request timeline for the
order reference and the existing failure alert for reconciliation instructions.

## 23. Mail review

Use the Work Center panel and standard buttons for pending email drafts.
Keep sender and subject readable at phone widths. Show plain text in the
normal editable request form and mark the sender as unverified. Require
confirmation before discarding a draft.

## 24. Process packages

Open the package dialog from the Team workflow toolbar. Use the existing
modal, controls and buttons. Stack source labels and local selectors on
small screens and explain missing options in text. Never combine import
with publication.
