import {
  nodeById,
  requestSubmitter,
  type PendingApproval,
} from '../domain/engine'
import type {
  AppState,
  ApprovalNode,
  Execution,
  HistoryEvent,
  Request,
  Workflow,
} from '../domain/types'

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
export function buildInboxItems(
  state: AppState,
  approvals: PendingApproval[],
): InboxItem[] {
  return approvals.flatMap((approval) => {
    const request = state.requests.find((r) => r.id === approval.requestId)
    const execution = state.executions.find((e) => e.id === approval.executionId)
    const node = execution
      ? nodeById(execution.workflowSnapshot, approval.nodeId)
      : undefined
    if (!request || !execution || !node || node.type !== 'approval') return []

    return [
      {
        approval,
        request,
        execution,
        workflow: state.workflows.find((w) => w.id === approval.workflowId),
        node,
        submitter: requestSubmitter(state, request.id),
      },
    ]
  })
}

/** Prior human decisions on an execution, in append-only history order. */
export function decisionEvents(
  state: AppState,
  executionId: string,
): HistoryEvent[] {
  return state.historyEvents
    .filter(
      (event) =>
        event.executionId === executionId &&
        (event.type === 'approved' || event.type === 'rejected'),
    )
    .sort((a, b) => a.seq - b.seq)
}
