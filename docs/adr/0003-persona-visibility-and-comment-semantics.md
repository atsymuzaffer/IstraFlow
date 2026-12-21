# Persona visibility and decision comment semantics in the demo slice

**Status:** Accepted — resolved by product-owner decision on 2026-12-21, superseding the provisional interpretation recorded during MVP hardening.

Spec story 26 originally asked the Inbox, available actions, and visible requests to "reflect the selected persona's Role", and story 22 implied rejection requires a comment while the behavior section (former spec line 152) only "encouraged" one. This ADR records the final, user-approved resolution of both questions.

## Decisions

- **Inbox is strictly persona-filtered** — pending approvals appear only for the selected persona's Role; this is the convincing role-based demonstration the story asks for.
- **The Requests list is intentionally cross-persona** (approved by the user). Requests carry no owner field; ownership is only derivable from history actors, and filtering the list per persona would empty it exactly when the demo switches to an approver persona to inspect execution history — and would hide the requester's own submitted request. Real per-user data-access authorization is explicitly V2 scope. Spec story 26 was amended to match.
- **Decision authorization is enforced by the engine per Role** regardless of list visibility: a persona cannot approve or reject an Approval node assigned to another Role.
- **Any persona may submit a request** in the demo. Submission is an action available to every role so a single-session demo never dead-ends; requester-only submission is an authorization concern of the real backend.
- **Rejection comments are required; approval comments are optional** (user decision, changing the provisional interpretation). Blank or whitespace-only rejection comments are refused at both layers: inline validation in the decision panel UI and a hard guard in the engine (`rejectExecution` throws before any state is committed). The rejection comment is preserved in the Execution History event. Spec story 22 and the approval/rejection behavior section were amended to match.

## Considered Options

- **Filter the Requests list per persona**: rejected — no ownership field exists, the derivation is fragile, and the demo flow (create as Requester, inspect as Manager/Finance) would lose exactly the requests being demonstrated. The user confirmed this resolution as final.
- **Keep rejection comments optional**: rejected by the user's final decision — a rejection without a reason leaves the requester with no actionable feedback, and the demo path cost of requiring one is negligible.
- **UI-only enforcement of the rejection comment**: rejected — the domain layer must refuse invalid decisions on its own so no caller can bypass the rule; the UI validation exists for immediate, well-placed feedback, not as the enforcement boundary.

## Consequences

The demo favors continuity over strict role simulation outside the Inbox, while decision integrity (role authorization, mandatory rejection rationale) is enforced at the engine seam. When real authentication lands, request ownership becomes a first-class field and the visibility semantics should be revisited — at that point this ADR is superseded, not amended.
