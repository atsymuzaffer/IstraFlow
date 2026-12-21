# IstraFlow

IstraFlow is a visual business process management (BPM) and approval workflow platform: users design processes on a canvas, submit business requests, and track them through approval steps.

## Language

**Workflow**:
A named, visual definition of a business process, composed of **Nodes** connected by directed edges. The design-time artifact edited on the designer canvas.
_Avoid_: process diagram, flowchart, template

**Node**:
A single typed step on a **Workflow** canvas. The five node types are Start, **Form**, **Condition**, **Approval**, and End.
_Avoid_: step (ambiguous with Approval steps), block, element

**Form**:
The set of fields a Form **Node** collects; submitted values become the **Request**'s data. A field may be **computed** — derived by the engine from other fields (e.g., total = quantity × unit price, exact decimal arithmetic) and never editable by the requester.
_Avoid_: schema, questionnaire

**Condition**:
A **Node** that evaluates a rule over the **Request**'s data and selects which outgoing branch the **Execution** follows.
_Avoid_: decision, gateway, router

**Request**:
A submitted business case (e.g., a purchase request) that traverses a **Workflow**; carries the **Form** data and a lifecycle status mirroring its **Execution**: `in-progress`, `approved`, `rejected` (a human decision), or `failed` (a system error such as an unmatched **Condition** or the transition cap — terminal, no further decisions).
_Avoid_: ticket, task, application, order

**Execution**:
The runtime record of a **Request** moving through a **Workflow**: current position, completed steps, and status. One Request has at most one active Execution.
_Avoid_: instance, run, process instance

**Approval**:
A decision point in an **Execution** where a **Role** approves or rejects; every decision is written to the **Execution History**.
_Avoid_: review, sign-off, authorization

**Role**:
A named responsibility (e.g., Manager, Finance Manager) that an Approval **Node** targets and that **Personas** assume in the demo.
_Avoid_: user type, permission, group

**Persona**:
A demo-only stand-in for an authenticated user: a selectable **Role** used to filter the **Inbox**. Replaced by real authentication in the full product.
_Avoid_: account, profile

**Inbox**:
The queue of pending **Approvals** belonging to the currently selected **Persona**'s **Role**.
_Avoid_: notification center, task list

**Execution History**:
The ordered, append-only record of events in an **Execution** (submissions, decisions, transitions), rendered as a timeline.
_Avoid_: audit log, activity feed, log
