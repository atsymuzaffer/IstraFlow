import { randomUUID } from 'node:crypto'
import type { AppState, Persona, Workflow } from '../src/domain/types.ts'
import type { DatabaseSync } from 'node:sqlite'
import { listPendingApprovals, overdue } from '../src/domain/engine.ts'
import { Problem } from './database.ts'
import { findWorkflow } from './workflows.ts'

export function checkResubmission(state: AppState, actor: Persona, sourceId: string, workflow: Workflow) {
  const source = state.requests.find(r => r.id === sourceId && r.ownerId === actor.id)
  if (!source) throw new Problem(403, 'Bu talebi yeniden gönderemezsiniz.')
  const original = state.executions.find(e=>e.requestId===sourceId)
  if (original && (original.parent || state.executions.some(e=>e.parent?.executionId===original.id)))
    throw new Problem(422,'Bağlı talebi tekrar göndermeden önce yöneticinize başvurun.')
  if (original && state.historyEvents.some(e=>e.executionId===original.id &&
    original.workflowSnapshot.nodes.some(n=>n.id===e.nodeId && n.type==='automation'&&n.config.kind==='http')))throw new Problem(422,'HTTP işlemi olan talebi yeniden göndermeden önce yöneticinize başvurun.')
  if (original && state.historyEvents.some(e=>e.executionId===original.id &&
    original.workflowSnapshot.nodes.some(n=>n.id===e.nodeId && n.type==='sql'))) {
    throw new Problem(422,'SQL işlemi bulunan başvuruyu tekrar göndermeden önce yöneticinize başvurun.')
  }
  const previous = findWorkflow(state, source.workflowId)
  if ((previous.familyId ?? previous.id) !== (workflow.familyId ?? workflow.id)
    || !['rejected', 'cancelled', 'failed'].includes(source.status)
    || state.requests.some(r => r.sourceId === source.id)) {
    throw new Problem(422, 'Talep yeniden gönderime uygun değil.')
  }
}

type Operation =
  | { action: 'comment'; requestId: string; comment: string }
  | { action: 'claim'; requestId: string }
  | { action: 'cancel'; requestId: string }
  | { action: 'delegate'; requestId: string; login: string }
  | { action: 'attach'; requestId: string; name: string; content: string }

const events = { claim: 'claimed', cancel: 'cancelled', comment: 'commented', delegate: 'delegated', attach: 'attached' } as const

export function updateRequest(db: DatabaseSync, state: AppState, actor: Persona, input: Operation) {
  const request = state.requests.find(r => r.id === input.requestId)
  const execution = state.executions.find(e => e.requestId === input.requestId)
  const owner = request?.ownerId === actor.id
  const assigned = listPendingApprovals(state, actor.role, actor.id, actor.roles).some(p => p.requestId === input.requestId)
  const allowed = input.action === 'delegate' || input.action === 'claim' ? assigned : owner || (input.action === 'comment' && assigned)
  if (!request || !execution || !allowed) throw new Problem(403, 'Bu işlem için yetkiniz yok.')
  if (execution.status !== 'running') throw new Problem(422, 'Talep zaten sonuçlandı.')
  if(input.action==='cancel' && db.prepare('SELECT 1 FROM deliveries WHERE execution=?').get(execution.id))throw new Problem(422,'HTTP işlemi başlatılmış talep geri çekilemez.')
  if (input.action==='cancel' && state.executions.some(e=>e.parent?.executionId===execution.id))
    throw new Problem(422,'Bağlı iş başlatıldıktan sonra talep geri çekilemez.')
  if (input.action==='cancel' && state.historyEvents.some(e=>e.executionId===execution.id &&
    execution.workflowSnapshot.nodes.some(n=>n.id===e.nodeId && n.type==='sql'))) {
    throw new Problem(422,'SQL adımına ulaşılan talep geri çekilemez.')
  }
  const at = new Date().toISOString()
  let data: Record<string, unknown> = {}
  if (input.action === 'comment') data = { comment: input.comment }
  if (input.action === 'claim') {
    const node = execution.workflowSnapshot.nodes.find(n => n.id === execution.currentNodeId)
    if (node?.type !== 'approval' || node.config.parallel?.length || execution.delegateId ||
        overdue(execution.updatedAt, Date.now(), node.config.deadline)) {
      throw new Problem(422, 'Yalnızca süresi dolmamış ortak görevler üstlenilebilir.')
    }
    // Keep the original deadline. Expiry releases the assignment to the role.
    execution.delegateId = actor.id
    data = { recipient: actor.name, recipientId: actor.id }
  }
  if (input.action === 'delegate') {
    const node=execution.workflowSnapshot.nodes.find(n=>n.id===execution.currentNodeId)
    if (node?.type!=='approval' || node.config.parallel?.length) throw new Problem(422,'Paralel adım devredilemez.')
    if (overdue(execution.updatedAt,Date.now(),node.config.deadline)) throw new Problem(422, 'Geciken onaylar tüm role açıktır.')
    const role = listPendingApprovals(state, actor.role, actor.id, actor.roles).find(p => p.requestId === request.id)!.role
    const user = db.prepare(`SELECT id, name FROM users LEFT JOIN staff ON users.id=staff.user_id WHERE login=? AND (role=? OR ? IN (SELECT value FROM json_each(profile, '$.roles'))) AND id<>? AND id<>? AND coalesce(active,1)=1`)
      .get(input.login, role, role, actor.id, request.ownerId ?? '')
    if (!user) throw new Problem(422, 'Aynı rolde başka bir kullanıcı adı girin.')
    execution.delegateId = String(user.id)
    data = { recipient: user.name, recipientId: user.id }
  }
  if (input.action === 'attach') {
    const bytes = Buffer.from(input.content, 'base64')
    const signature = input.name.toLowerCase().endsWith('.pdf')
      ? Buffer.from('%PDF-') : Buffer.from('89504e470d0a1a0a', 'hex')
    if (bytes.length > 1048576 || !bytes.subarray(0, signature.length).equals(signature)) {
      throw new Problem(422, 'En fazla 1 MB boyutunda PDF veya PNG dosyası seçin.')
    }
    const count = db.prepare('SELECT count(*) AS n FROM files WHERE request_id=?').get(request.id)
    if (Number(count?.n) >= 5) throw new Problem(422, 'En fazla beş dosya ekleyebilirsiniz.')
    const fileId = randomUUID()
    db.prepare('INSERT INTO files VALUES (?,?,?,?)').run(fileId, request.id, input.name, bytes)
    data = { fileId, name: input.name }
  }
  state.historyEvents.push({
    id: randomUUID(), executionId: execution.id, actorId: actor.id, actor: actor.name,
    seq: 1 + state.historyEvents.filter(e => e.executionId === execution.id).length,
    type: events[input.action], at, nodeId: execution.currentNodeId ?? undefined, data,
  })
  if (input.action === 'cancel') {
    execution.status = request.status = 'cancelled'
    execution.updatedAt = at
    execution.currentNodeId = null
  }
  return { state, result: request, target: request.id, action: input.action }
}
