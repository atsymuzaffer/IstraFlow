import { checkResubmission, updateRequest } from './requests.ts'
import { findWorkflow, isActive, manageWorkflow } from './workflows.ts'
import { z } from 'zod'
import type { DatabaseSync } from 'node:sqlite'
import { createWorkflowService } from '../src/domain/service.ts'
import { listPendingApprovals } from '../src/domain/engine.ts'
import type { AppState, Persona } from '../src/domain/types.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'

const id = z.string().min(1).max(128)
const position = z.object({ x: z.number(), y: z.number() })
const label = z.string().max(200)
const key = id.refine(value => !(value.trim() in Object.prototype) && value.trim() !== 'prototype')
const field = z.object({
  key, label, required: z.boolean(), type: z.enum(['text', 'textarea', 'number']),
  computed: z.object({ op: z.literal('multiply'), operands: z.tuple([key, key]) }).optional(),
})
const scalar = z.union([z.string().max(4096), z.number()])
const graph = { workflowId: id }
const node = { ...graph, nodeId: id }
const config = { ...node, label }
const decision = { executionId: id, comment: z.string().max(2000).optional() }
const command = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['copy','version','publish','archive']), ...graph, name: z.string().trim().min(1).max(80).optional() }),
  z.object({ action: z.literal('delegate'), requestId: id, login: z.string().trim().toLowerCase().max(96) }),
  z.object({ action: z.literal('attach'), requestId: id, name: z.string().max(140).regex(/^[\p{L}\p{N} _()-]+\.(pdf|png)$/iu), content: z.base64().max(1398104) }),
  z.object({ action: z.literal('cancel'), requestId: id }),
  z.object({ action: z.literal('comment'), requestId: id, comment: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.literal('submitRequest'), sourceId: id.optional(), ...graph, formData: z.record(key, scalar) }),
  z.object({ action: z.enum(['approve', 'reject']), ...decision }),
  z.object({ action: z.literal('addWorkflowNode'), ...graph, position,
    type: z.enum(['start', 'end', 'form', 'approval', 'condition']) }),
  z.object({ action: z.literal('moveWorkflowNode'), ...node, position }),
  z.object({ action: z.literal('removeWorkflowNode'), ...node }),
  z.object({ action: z.literal('addWorkflowEdge'), ...graph,
    sourceNodeId: id, targetNodeId: id, label: label.optional() }),
  z.object({ action: z.literal('removeWorkflowEdge'), ...graph, edgeId: id }),
  z.object({ action: z.literal('configureWorkflowNode'), config: z.discriminatedUnion('type', [
    z.object({ ...config, type: z.enum(['start', 'end']) }),
    z.object({ ...config, type: z.literal('approval'), role: id }),
    z.object({ ...config, type: z.literal('form'), fields: z.array(field).max(100) }),
    z.object({ ...config, type: z.literal('condition'),
      rule: z.object({ field: key, operator: z.enum(['eq','neq','gt','gte','lt','lte','contains']), value: scalar }),
      branches: z.array(z.object({ edgeId: id, label })).max(10) }),
  ]) }),
])
const envelope = z.object({ revision: z.int().nonnegative(), userId: id, command })

export function visibleState(state: AppState, actor: Persona): AppState {
  const pending = listPendingApprovals(state, actor.role, actor.id)
  const allowed = new Set(pending.map(item => item.executionId))
  for (const event of state.historyEvents) {
    if (event.actorId === actor.id && ['submitted','approved','rejected'].includes(event.type)) allowed.add(event.executionId)
  }
  const executions = state.executions.filter(e => allowed.has(e.id))
  const requests = new Set(executions.map(e => e.requestId))
  return {
    ...state,
    workflows: actor.role === 'Designer' ? state.workflows
      : state.workflows.filter(w => isActive(w) || executions.some(e => e.workflowId === w.id)),
    roles: state.roles.filter(r => r.name !== 'Requester'),
    personas: [actor], executions,
    requests: state.requests.filter(r => requests.has(r.id)),
    historyEvents: state.historyEvents.filter(e => allowed.has(e.executionId)),
  }
}

function requireAccess(allowed: boolean) {
  if (!allowed) throw new Problem(403, 'Bu işlem için yetkiniz yok.')
}

function execute(db: DatabaseSync, state: AppState, actor: Persona, input: z.infer<typeof command>) {
  const service = createWorkflowService(null, state)
  const action = input.action
  let result
  let target
  if ('requestId' in input) return updateRequest(db, state, actor, input)
  if (input.action === 'submitRequest') {
    requireAccess(actor.role === 'Requester')
    requireAccess(state.workflows.some(w => w.id === input.workflowId && isActive(w)))
    if (input.sourceId) checkResubmission(state, actor, input.sourceId, findWorkflow(state, input.workflowId))
    result = service.submitRequest({ ...input, actor })
    result.ownerId = actor.id
    result.sourceId = input.sourceId
    target = result.id
  } else if ('executionId' in input) {
    requireAccess(service.listPendingApprovals(actor.role, actor.id).some(p => p.executionId === input.executionId))
    result = service[input.action]({ ...input, actor })
    target = result.id
  } else {
    requireAccess(actor.role === 'Designer')
    target = 'config' in input ? input.config.workflowId : input.workflowId
    const workflow = findWorkflow(state, target)
    switch (input.action) {
      case 'copy': case 'version': case 'archive': case 'publish': {
        const result = manageWorkflow(state, workflow, input.action, input.name)
        return { state, result, target: result.id, action }
      }
    }
    requireAccess(workflow.lifecycle === 'draft')
    switch (input.action) {
      case 'configureWorkflowNode': result = service.configureWorkflowNode(input.config); break
      case 'moveWorkflowNode': result = service.moveWorkflowNode(input); break
      case 'removeWorkflowNode': service.removeWorkflowNode(input); break
      case 'addWorkflowNode': result = service.addWorkflowNode(input); break
      case 'addWorkflowEdge': result = service.addWorkflowEdge(input); break
      case 'removeWorkflowEdge': service.removeWorkflowEdge(input); break
    }
  }
  const next = service.getState()
  for (const event of next.historyEvents.slice(state.historyEvents.length)) {
    if (event.type === 'submitted' || event.type === 'approved' || event.type === 'rejected') {
      event.actorId = actor.id
    }
  }
  return { state: next, result, action, target }
}

export function dispatch(db: DatabaseSync, actor: Persona, body: unknown) {
  const parsed = envelope.safeParse(body)
  if (!parsed.success) throw new Problem(400, 'Geçersiz işlem veya alan değeri.')
  const input = parsed.data
  requireAccess(input.userId === actor.id)
  return transaction(db, () => {
    const { revision, state } = readWorkspace(db)
    if (revision !== input.revision) {
      throw new Problem(409, 'Veriler değişti. Güncel durumu kontrol edip tekrar deneyin.')
    }
    let change
    try {
      change = execute(db, state, actor, input.command)
    } catch (error) {
      if (error instanceof Problem) throw error
      throw new Problem(422, error instanceof Error ? error.message : 'İşlem geçersiz.')
    }
    writeWorkspace(db, actor, change.action, change.target, revision + 1, change.state)
    return { revision: revision + 1, state: visibleState(change.state, actor), result: change.result }
  })
}
