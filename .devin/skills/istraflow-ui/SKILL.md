---
name: istraflow-ui
description: "IstraFlow visual design system enforcement. Use for ANY frontend/UI work — components, views, styling, layout, icons, motion, or visual review. DESIGN.md is the source of truth; this skill keeps every session visually consistent."
---

# IstraFlow UI

Enforce the IstraFlow design system on all frontend work. **`DESIGN.md` at the repo root is the single source of truth** — read it before writing or changing any UI code. If a design question isn't answered there, ask rather than inventing a new pattern.

## Non-negotiables

1. **Tokens only.** Colors, spacing, radii, shadows, and type sizes come from `DESIGN.md` — never hardcode hex values, pixel spacings, or font sizes that aren't in the scale. New tokens require a `DESIGN.md` update first.
2. **No visual drift between sessions.** Before building UI, check existing components for the same pattern (buttons, badges, inputs, panels, list rows) and reuse the established treatment. If none exists, follow `DESIGN.md` component guidelines exactly.
3. **Component guidelines are contracts.** Buttons, status badges, inputs, timeline, empty states, and node anatomy are specified in `DESIGN.md` §11 and §10 — implement them as specified, not "in the spirit of".
4. **Node grammar is fixed.** Start/End = pills, Form/Approval = 216px cards, Condition = chamfered card, per `DESIGN.md` §10. Node accents appear only on icon chips, handles, type labels, and branch labels.
5. **Motion is rationed.** Stillness by default; the animated live-path dash is reserved for in-flight Executions only (`DESIGN.md` §8). No decorative animation.
6. **Copy conventions.** Turkish UI copy, sentence case, plain verbs, no all-caps labels, no middle-dot meta strings, no `→` link suffixes.
7. **Accessibility floor.** Visible accent focus rings, status never by color alone, `prefers-reduced-motion` respected.

## Relationship to other skills

- Use alongside `frontend-design` when a genuinely new visual direction is needed — `frontend-design` proposes, `DESIGN.md` + this skill dispose. Brand-level changes go through `DESIGN.md` edits, not ad-hoc styling.
- UI implementation still follows `/vikunja-workflow` and `/implement`; this skill governs *how* the UI looks, not *when* work happens.

## UI review checklist

Before reporting any UI work as done, verify each item:

- [ ] All colors come from the token set (no stray hex values in components)
- [ ] Type sizes/weights match the `DESIGN.md` scale; Geist Sans only
- [ ] Spacing uses the 4px scale; radius follows the radius table
- [ ] Readable text uses `--fg-2` or brighter; `--fg-3` only for placeholders, decorative marks, and non-essential hints (AA contrast)
- [ ] Status uses semantic badges (dot + label), not color alone
- [ ] Node visuals match §10 anatomy (chip, type label, title, summary, handles, states)
- [ ] Canvas edges are `#52525B` at 1.75px with directional arrowheads; the animated live path appears only for in-flight Executions
- [ ] List rows are content-driven height with 6px gaps; badges and amounts never overflow or overlap row bounds
- [ ] Accent `#6366F1` appears only where specified (primary actions, active states, focus, live path)
- [ ] Focus-visible rings present on all interactive elements
- [ ] Empty/loading/error states implemented per §11 where the view has them
- [ ] Turkish copy is sentence case with plain verbs
- [ ] No gradients, glassmorphism, all-caps labels, or decorative animation introduced

## Visual verification

When a browser or preview environment is available, verify the result visually before reporting done — screenshot the changed views and compare against `docs/design/preview.html` and `DESIGN.md`. Check at minimum: the designer canvas, the view you changed, and one adjacent view for consistency. If no browser is available, say so explicitly in the report and list what still needs visual verification.
