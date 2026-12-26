import { nodeById, type PendingApproval } from '../domain/engine'
import type { AppState, ApprovalNode, Execution, HistoryEvent, Request, Workflow } from '../domain/types'

/** Presentation model joining a derived pending approval to its read-only context. */
export interface InboxItem {
  approval: PendingApproval
  request: Request
  execution: Execution
  workflow?: Workflow
  node: ApprovalNode
  submitter: string | null
}

/**
 * Joins service-derived pending approvals with domain state for rendering.
 * The role filter itself stays in the engine/service; this is only a read model.
 */
export function buildInboxItems(state: AppState, approvals: PendingApproval[]): InboxItem[] {
  if (!approvals.length) return []
  const requests = new Map(state.requests.map((r) => [r.id, r]))
  const executions = new Map(state.executions.map((e) => [e.id, e]))
  const workflows = new Map(state.workflows.map((w) => [w.id, w]))
  const submitters = new Map(
    state.historyEvents.filter((h) => h.type === 'submitted').map((h) => [h.executionId, h.actor]),
  )
  return approvals.flatMap((approval) => {
    const request = requests.get(approval.requestId)
    const execution = executions.get(approval.executionId)
    const node = execution ? nodeById(execution.workflowSnapshot, approval.nodeId) : undefined
    if (!request || !execution || !node || node.type !== 'approval') return []

    return [
      {
        approval,
        request,
        execution,
        workflow: workflows.get(approval.workflowId),
        node,
        submitter: submitters.get(execution.id) ?? null,
      },
    ]
  })
}

/** Prior human decisions on an execution, in append-only history order. */
export function decisionEvents(state: AppState, executionId: string): HistoryEvent[] {
  return state.historyEvents
    .filter(
      (event) =>
        event.executionId === executionId && (event.type === 'approved' || event.type === 'rejected'),
    )
    .sort((a, b) => a.seq - b.seq)
}
