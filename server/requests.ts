import { randomUUID } from 'node:crypto'
import type { AppState, Persona, Workflow } from '../src/domain/types.ts'
import { listPendingApprovals } from '../src/domain/engine.ts'
import { Problem } from './database.ts'
import { findWorkflow } from './workflows.ts'

export function checkResubmission(state: AppState, actor: Persona, sourceId: string, workflow: Workflow) {
  const source = state.requests.find(r => r.id === sourceId && r.ownerId === actor.id)
  if (!source) throw new Problem(403, 'Bu talebi yeniden gönderemezsiniz.')
  const previous = findWorkflow(state, source.workflowId)
  if ((previous.familyId ?? previous.id) !== (workflow.familyId ?? workflow.id)
    || !['rejected', 'cancelled', 'failed'].includes(source.status)
    || state.requests.some(r => r.sourceId === source.id)) {
    throw new Problem(422, 'Talep yeniden gönderime uygun değil.')
  }
}

export function updateRequest(state: AppState, actor: Persona, input:
  { action: 'comment'; requestId: string; comment: string } | { action: 'cancel'; requestId: string }) {
  const request = state.requests.find(r => r.id === input.requestId)
  const execution = state.executions.find(e => e.requestId === input.requestId)
  const owner = request?.ownerId === actor.id
  const assigned = listPendingApprovals(state, actor.role).some(p => p.requestId === input.requestId)
  if (!request || !execution || (!owner && (input.action === 'cancel' || !assigned))) {
    throw new Problem(403, 'Bu işlem için yetkiniz yok.')
  }
  if (execution.status !== 'running') throw new Problem(422, 'Talep zaten sonuçlandı.')
  const at = new Date().toISOString()
  state.historyEvents.push({
    id: randomUUID(), executionId: execution.id, actorId: actor.id, actor: actor.name,
    seq: 1 + state.historyEvents.filter(e => e.executionId === execution.id).length,
    type: input.action === 'cancel' ? 'cancelled' : 'commented', at,
    nodeId: execution.currentNodeId ?? undefined,
    ...(input.action === 'comment' ? { data: { comment: input.comment } } : {}),
  })
  if (input.action === 'cancel') {
    execution.status = request.status = 'cancelled'
    execution.updatedAt = at
    execution.currentNodeId = null
  }
  return { state, result: request, target: request.id, action: input.action }
}
