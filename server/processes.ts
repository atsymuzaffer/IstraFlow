import type { DatabaseSync } from 'node:sqlite'
import { hasRole, inAudience, isActive } from '../src/domain/access.ts'
import {
  convert,
  fieldType,
  routeTarget,
  sourceValue,
  variableSources,
  type Automation,
  type ExceptionKey,
  type Branch,
  type Variable,
} from '../src/domain/automation.ts'
import {
  finishAutomation,
  formFieldsOf,
  nodeById,
  outgoingEdges,
  submitRequest,
} from '../src/domain/engine.ts'
import { visibleFields } from '../src/domain/formAccess.ts'
import { gridText } from '../src/domain/grid.ts'
import { project } from '../src/domain/lookup.ts'
import type {
  AppState,
  Execution,
  FormValues,
  Persona,
  Request,
  Workflow,
  WorkflowSnapshot,
} from '../src/domain/types.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'
import { prepareValues } from './formAccess.ts'
import { definitionById, queryLookup } from './lookup.ts'
import { privateCapture } from '../src/domain/capture.ts'
import { checkEndpoint, deliver } from './delivery.ts'
import { runWrites } from './mutation.ts'
import { findWorkflow } from './workflows.ts'

type Read = Extract<Automation, { kind: 'read' }>
type Fork = Extract<Automation, { kind: 'fork' }>
type Result = Parameters<typeof finishAutomation>[2]

export function owner(db: DatabaseSync, request: Pick<Request,'ownerId'>): Persona {
  const user = db
    .prepare(
      `SELECT id,name,role,profile FROM users LEFT JOIN staff ON staff.user_id=users.id
    WHERE id=? AND coalesce(active,1)=1 AND coalesce(reset,0)=0`,
    )
    .get(request.ownerId ?? '')
  if (!user) throw new Problem(403, 'Başvuranın hesabı kullanılamıyor.')
  const { roles, branch, department } = JSON.parse(String(user.profile ?? '{}'))
  const actor = {
    id: String(user.id),
    name: String(user.name),
    role: String(user.role),
    roles,
    branch,
    department,
  }
  if (!hasRole(actor, 'Requester')) throw new Problem(403, 'Başvuranın talep açma izni yok.')
  return actor
}

function family(w: Workflow) {
  return w.familyId ?? w.id
}

function checkChild(graph: WorkflowSnapshot, nodeId: string, b: Branch, target: Workflow) {
  const fields = formFieldsOf(target)
  const sources = variableSources(graph, nodeId)
  if (!isActive(target)) throw new Problem(422, 'Bağlı süreç sürümü yayında olmalı.')
  if (fields.some((f) => f.lookupId || f.fill))
    throw new Problem(
      422,
      'Bağlı sürecin giriş formunda SQL listesi kullanılamaz. Veriyi önce ana süreçte alın.',
    )
  if (new Set(b.bindings.map((m) => m.target)).size !== b.bindings.length)
    throw new Problem(422, 'Her hedef alanı bir kez eşleyin.')
  for (const m of b.bindings) {
    const t = fields.find((f) => f.key === m.target)
    const s = sources.find((f) => f.key === m.source)
    if (!s || !t || privateCapture(t) || t.computed || fieldType(t) !== s.type)
      throw new Problem(422, 'Bağlı süreçte alan türlerini ve eşlemeleri kontrol edin.')
  }
  if (
    fields.some(
      (f) => f.required && !f.computed && !f.visibleIf && !b.bindings.some((m) => m.target === f.key),
    )
  )
    throw new Problem(422, 'Bağlı sürecin zorunlu alanlarını eşleyin.')
}

// A downstream request can reach a different audience. Never transfer a private
// field, a masked table or an amount computed from a private column.
export function transferable(graph: WorkflowSnapshot, source: string) {
  const fields = formFieldsOf(graph)
  const unrestricted = visibleFields(fields, { name: '', id: '', role: '' })
  if (source.startsWith('var:')) {
    const n = nodeById(graph, source.slice(4))
    if (n?.type === 'automation' && n.config.kind === 'set') source = n.config.source
  }
  if (!source.startsWith('field:')) return true
  const f = unrestricted.find((f) => 'field:' + f.key === source)
  return !!f && !privateCapture(f) && f.grid?.length === fields.find((column) => column.key === f.key)?.grid?.length
}

export function linkAutomation(db: DatabaseSync, state: AppState, w: Workflow) {
  for (const n of w.nodes) {
    if (n.type !== 'automation') continue
    const c = n.config
    if(c.kind==='http'){
      checkEndpoint(c)
      if(c.fields.some(key=>!transferable(w,'field:'+key))) throw new Problem(422,'Kısıtlı alanlar bir HTTP hedefine gönderilemez.')
    }
    if (c.kind === 'read') {
      const def = definitionById(db, c.lookupId)
      if (!['$label', '$value', '$count', '$rows', ...(def.extra ?? [])].includes(c.column))
        throw new Problem(422, 'SQL okuma sütununu kontrol edin.')
      if (
        def.filters.some(
          (fl) =>
            fl.operator === 'selection' &&
            !formFieldsOf(w).some(
              (f) => f.key === fl.value && ['lookup', 'select', 'radio'].includes(f.type),
            ),
        )
      )
        throw new Problem(422, 'SQL filtresi için formda bir seçim alanı tanımlayın.')
    }
    if (c.kind === 'fork')
      for (const b of c.branches) {
        const child = findWorkflow(state, b.workflowId)
        if (family(child) === family(w)) throw new Problem(422, 'Süreç kendisini başlatamaz.')
        checkChild(w, n.id, b, child)
        if (b.bindings.some((m) => !transferable(w, m.source)))
          throw new Problem(422, 'Kısıtlı bir alanı başka bir sürece aktaramazsınız.')
      }
    // Every route to a consumer must first visit its variable producer.
    const inputs =
      c.kind === 'fork'
        ? c.branches.flatMap((b) => b.bindings.map((m) => m.source))
        : c.kind === 'route'
          ? [c.source]
          : []
    for (const source of new Set(inputs)) {
      if (source.startsWith('field:')) continue
      const producer = source.slice(source.indexOf(':') + 1)
      const todo = w.nodes.filter((x) => x.type === 'start').map((x) => x.id)
      const seen = new Set<string>()
      while (todo.length) {
        const id = todo.pop()!
        if (seen.has(id)) continue
        seen.add(id)
        if (id === n.id) throw new Problem(422, 'Karar veya değişken, kullanıldığı her yolda önce atanmalı.')
        const item = nodeById(w, id)
        for (const e of outgoingEdges(w.edges, id)) {
          if (
            id !== producer ||
            (item?.type === 'automation' &&
              item.config.kind === 'read' &&
              (e.id === item.config.empty || e.id === item.config.error))
          )
            todo.push(e.targetNodeId)
        }
      }
    }
  }
}

function valueOf(e: Execution, r: Request, key: string) {
  return sourceValue(key, r.formData, formFieldsOf(e.workflowSnapshot), e.variables)
}

function startChildren(
  db: DatabaseSync,
  state: AppState,
  exec: Execution,
  request: Request,
  nodeId: string,
  c: Fork,
) {
  const actor = owner(db, request)
  const ancestors = new Set<string>()
  const byId = new Map(state.executions.map((e) => [e.id, e]))
  let root = exec
  for (;;) {
    const key = family(findWorkflow(state, root.workflowId))
    if (ancestors.has(key) || ancestors.size >= 6) throw new Error('Derinlik sınırı')
    ancestors.add(key)
    if (!root.parent) break
    root = byId.get(root.parent.executionId)!
  }
  const tree = new Set([root.id])
  for (const e of state.executions) if (e.parent && tree.has(e.parent.executionId)) tree.add(e.id)
  if (tree.size + c.branches.length > 33) throw new Error('İş sayısı sınırı')
  // submitRequest returns a fresh state. Publish the whole group together only
  // after every mapping, authorization and child submission has succeeded.
  let staged = state
  const children: Execution[] = []
  for (const b of c.branches) {
    const w = findWorkflow(state, b.workflowId)
    if (!inAudience(actor, w) || ancestors.has(family(w))) throw new Error('Süreç başlatılamadı')
    checkChild(exec.workflowSnapshot, nodeId, b, w)
    const input: FormValues = {}
    for (const m of b.bindings) {
      if (!transferable(exec.workflowSnapshot, m.source)) throw new Error('Kısıtlı veri')
      const value = valueOf(exec, request, m.source)
      if (value === undefined) continue
      input[m.target] = Array.isArray(value)
        ? gridText(value)
        : typeof value === 'boolean'
          ? value
            ? 'yes'
            : ''
          : value
    }
    prepareValues(w, actor, input)
    const created = submitRequest(staged, { actor, workflowId: w.id, formData: input })
    staged = created.state
    const child = staged.executions.at(-1)!
    child.parent = { executionId: exec.id, nodeId, name: b.name, wait: b.wait }
    created.request.ownerId = actor.id
    created.request.title = b.name + ' #' + created.request.id.slice(-6)
    const event = staged.historyEvents.findLast((h) => h.executionId === child.id && h.type === 'submitted')!
    event.actorId = actor.id
    children.push(child)
  }
  Object.assign(state, staged)
  return children
}

function join(children: Execution[], execution: Execution, c: Fork, now: number): Result | undefined {
  const required = children.filter((e) => e.parent?.wait)
  function exception(reason: ExceptionKey, outcome: string): Result {
    const edgeId = c.review?.[reason]
    if (edgeId) {
      const target = execution.workflowSnapshot.edges.find(
        (edge) => edge.id === edgeId && edge.sourceNodeId === execution.currentNodeId,
      )
      if (target && nodeById(execution.workflowSnapshot, target.targetNodeId)?.type === 'approval')
        return { edgeId, outcome: outcome + ' İncelemeye gönderildi.' }
    }
    return { stop: reason === 'rejected' ? 'rejected' : 'failed', outcome }
  }
  const bad = required.find((e) => e.status !== 'running' && e.status !== 'approved')
  if (bad?.status === 'rejected') return exception('rejected', 'Bağlı iş reddedildi.')
  if (bad?.status === 'cancelled') return exception('cancelled', 'Bağlı iş geri çekildi.')
  if (bad) return exception('failed', 'Bağlı iş hata verdi.')
  if (c.timeout) {
    const deadline = Date.parse(execution.updatedAt) + c.timeout * 3600000
    if (required.some((e) => (e.status === 'running' ? now : Date.parse(e.updatedAt)) >= deadline))
      return exception('timeout', 'Bağlı işleri bekleme süresi doldu.')
  }
  if (required.some((e) => e.status === 'running')) return
  const reviews = new Set(Object.values(c.review ?? {}))
  const edge = outgoingEdges(execution.workflowSnapshot.edges, execution.currentNodeId!).find(
    (e) => !reviews.has(e.id),
  )
  return {
    edgeId: edge?.id,
    outcome: required.length ? 'Beklenen işler tamamlandı' : 'Bağımsız işler başlatıldı',
  }
}

// Index all groups once per poll. Idle waits should not cause a full
// workspace decode and lock acquisition for each parent every 15 seconds.
export function readyProcesses(state: AppState, now: number) {
  const groups = new Map<string, Execution[]>()
  for (const e of state.executions) {
    if (!e.parent) continue
    const id = e.parent.executionId
    const children = groups.get(id) ?? []
    children.push(e)
    groups.set(id, children)
  }
  return state.executions.filter((e) => {
    if (e.status !== 'running') return false
    const node = nodeById(e.workflowSnapshot, e.currentNodeId)
    if (node?.type !== 'automation') return false
    if (node.config.kind !== 'fork') return true
    const children = groups.get(e.id)?.filter((child) => child.parent?.nodeId === node.id) ?? []
    return !children.length || !!join(children, e, node.config, now)
  })
}

async function readValue(
  db: DatabaseSync,
  e: Execution,
  r: Request,
  actor: Persona,
  c: Read,
): Promise<Result> {
  const error = (empty: boolean): Result => {
    const edgeId = empty ? c.empty : c.error
    return {
      outcome: empty ? 'SQL kaydı bulunamadı' : 'SQL okuması veya sonuç türü doğrulanamadı',
      edgeId,
      stop: edgeId ? undefined : 'failed',
    }
  }
  try {
    const def = definitionById(db, c.lookupId)
    const selected: Record<string, string> = Object.create(null)
    for (const f of def.filters)
      if (f.operator === 'selection') {
        const v = r.formData[f.value]
        if (!v) return error(true)
        selected[f.value] = String(v)
      }
    // Detect ambiguous scalar results within the saved list limit.
    const scalar = !['$count', '$rows'].includes(c.column)
    if (scalar) def.limit = Math.min(2, def.limit)
    const rows = await queryLookup(def, actor, selected)
    if (!rows.length) return error(true)
    if (scalar && rows.length !== 1) return error(false)
    let value: Variable
    if (c.column === '$count') value = rows.length
    else if (c.column === '$rows') {
      value = rows.map((row) => ({ ...row.extra, value: row.value, label: row.label }))
      gridText(value)
    } else value = convert(project(rows[0], c.column), c.dataType)
    const exit = outgoingEdges(e.workflowSnapshot.edges, e.currentNodeId!).find(
      (edge) => edge.id !== c.error && edge.id !== c.empty,
    )
    return { value, edgeId: exit?.id, outcome: 'SQL sonucu alındı' }
  } catch {
    return error(false)
  }
}

// A job may enter a write only when it just advanced to that step. A restart
// scan or a child notification can resume automation, never a parked write.
type Job = { id: string; sql: boolean; forkId?: string }
export async function driveProcesses(
  db: DatabaseSync,
  actor: Persona | null,
  executionId: string,
  now = Date.now(),
  allowSql = true,
) {
  const jobs: Job[] = [{ id: executionId, sql: allowSql }]
  while (jobs.length) {
    const job = jobs.shift()!
    const { state } = readWorkspace(db)
    const current = state.executions.find((e) => e.id === job.id)
    if (!current) continue
    if (job.forkId && (current.status !== 'running' || current.currentNodeId !== job.forkId)) continue
    if (current.status !== 'running') {
      const parent = current.parent
      if (parent?.wait) jobs.push({ id: parent.executionId, forkId: parent.nodeId, sql: false })
      continue
    }
    const node = nodeById(current.workflowSnapshot, current.currentNodeId)
    if (node?.type === 'sql' && job.sql) {
      await runWrites(db, actor, current.id)
      jobs.push({ id: current.id, sql: false })
      continue
    }
    if (node?.type !== 'automation') continue
    const entry = (s: AppState) =>
      s.historyEvents.findLast((h) => h.executionId === job.id && h.type === 'node-entered')?.id
    const entered = entry(state)
    let read: Result | undefined
    let reader: Persona | undefined
    let delivery
    if(node.config.kind==='http' && entered){
      const request=state.requests.find(r=>r.id===current.requestId)!
      try{owner(db,request)}catch{delivery={ok:false,code:0}}
      delivery??=await deliver(db,current,request,entered,node.config)
      if(!delivery)continue
    }
    const response=delivery
    if (node.config.kind === 'read') {
      const record = state.requests.find((r) => r.id === current.requestId)!
      try {
        reader = owner(db, record)
        read = await readValue(db, current, record, reader, node.config)
      } catch {
        /* An inactive requester must not take a fallback route. */
      }
    }
    transaction(db, () => {
      const { state: latest, revision } = readWorkspace(db)
      const e = latest.executions.find((item) => item.id === job.id)
      if (!e || e.status !== 'running' || e.currentNodeId !== node.id || entry(latest) !== entered) return
      const request = latest.requests.find((r) => r.id === e.requestId)!
      const c = node.config
      let result: Result | undefined
      let created: Execution[] = []
      try {
        switch (c.kind) {
          case 'http':{
            if (c.operation === 'purchaseOrder') {
              const receipt = response && 'receipt' in response && response.receipt
              const invalid = response && 'invalid' in response && response.invalid
              const status = response?.code ? ' (HTTP ' + response.code + ')' : ''
              result = receipt ? { outcome: 'ERP siparişi oluşturuldu / ' + receipt }
                : { stop: 'failed', outcome: invalid
                  ? 'ERP siparişi gönderilmedi. Onayı, ürün adını, pozitif tam sayı adedi ve birim fiyatı kontrol edin.'
                  : 'ERP siparişi doğrulanamadı' + status + '. Yeniden göndermeden ERP kayıtlarını kontrol edin. Talep ' + request.id }
              break
            }
            const outcome=response?.code?'HTTP '+response.code:'HTTP teslimi doğrulanamadı'
            if(response?.ok){
              const success=outgoingEdges(e.workflowSnapshot.edges,node.id).find(x=>x.id!==c.error)
              result={outcome,edgeId:success?.id}
            }else result=c.error?{outcome,edgeId:c.error}:{outcome,stop:'failed'}
            break
          }
          case 'set':
            result = { outcome: 'Değişken atandı', value: convert(valueOf(e, request, c.source), c.dataType) }
            break
          case 'route':
            result = { outcome: 'Karar yolu seçildi', edgeId: routeTarget(c, valueOf(e, request, c.source)) }
            break
          case 'read':
            if (!reader || !read || JSON.stringify(reader) !== JSON.stringify(owner(db, request)))
              throw new Error('Stale requester')
            result = read
            break
          case 'fork': {
            let children = latest.executions.filter(
              (child) => child.parent?.executionId === e.id && child.parent.nodeId === node.id,
            )
            if (!children.length) {
              created = startChildren(db, latest, e, request, node.id, c)
              children = created
            }
            result = join(children, e, c, now)
            break
          }
        }
      } catch {
        result = {
          stop: 'failed',
          outcome:
            c.kind === 'fork'
              ? 'Bağlı işler başlatılamadı. Sürüm, yetki ve alan eşlemelerini kontrol edin.'
              : 'Süreç işlemi doğrulanamadı.',
        }
      }
      if (!result && !created.length) return
      if (result) finishAutomation(latest, e, result)
      writeWorkspace(db, actor, 'automation', e.requestId, revision + 1, latest)
      for (const child of created) jobs.push({ id: child.id, sql: true })
      if (result) jobs.push({ id: e.id, sql: true })
    })
  }
}
