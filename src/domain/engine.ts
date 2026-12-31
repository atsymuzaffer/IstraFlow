import { ambiguousEnglish } from './captions.ts'
import { numericWidgetIssue } from './widgets.ts'
import { reversedRange, structuredFieldIssue } from './structuredInput.ts'
import { calculate, checkGrid, checkReview, gridIssue, numeric, rowsOf, sumColumn } from './grid.ts'
import { hasRole } from './access.ts'
import { actionIssue, automationIssue, type Variable } from './automation.ts'
import { eventIssue, submitGuards } from './formEvents.ts'
import { formulaIssue, formulaSources, matchesRule, fieldVisible, reviewable, validFieldRule, inputIssue, lineTotal } from './fields.ts'
import type {
  AppState,
  Persona,
  ConditionRule,
  ConditionConfig,
  Edge,
  Execution,
  FormField,
  FormValues,
  HistoryEvent,
  HistoryEventType,
  Request,
  Role,
  Workflow,
  WorkflowNode,
} from './types.ts'
import type {
  DecisionInput,
  SubmitRequestInput,
  ValidationIssue,
} from './service.ts'

/**
 * Framework-free execution engine (ADR-0001, spec §Workflow execution rules).
 * Exported entry points are pure over AppState — they return new state
 * snapshots; internal traversal helpers mutate working copies. React never
 * reaches in here; the service layer owns persistence and commit.
 */

/** Hard cap on node entries per Execution — cycles fail instead of looping. */
export const MAX_NODE_TRANSITIONS = 100

const OTHERWISE_LABEL = 'otherwise'

export const CONDITION_OPERATORS: ReadonlySet<string> = new Set([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
])
export const NUMERIC_CONDITION_OPERATORS: ReadonlySet<string> = new Set([
  'gt',
  'gte',
  'lt',
  'lte',
])

function isLabelled(edge: Edge): boolean {
  return typeof edge.label === 'string' && edge.label.trim() !== ''
}

function labelOf(edge: Edge): string {
  return (edge.label ?? '').trim().toLowerCase()
}

/**
 * Structural validation (spec §Workflow validation). Messages are Turkish —
 * they surface to designers and requesters unchanged.
 */
export function validateWorkflow(
  workflow: Workflow,
  roles: Role[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const error = (message: string, nodeId?: string) => {
    issues.push({ severity: 'error', nodeId, message })
  }
  const warning = (message: string, nodeId?: string) => {
    issues.push({ severity: 'warning', nodeId, message })
  }
  const nodesById = new Map(workflow.nodes.map((n) => [n.id, n]))
  const outgoing = new Map<string, Edge[]>()
  const nodeIdCounts = new Map<string, number>()
  const edgeIdCounts = new Map<string, number>()
  for (const node of workflow.nodes) {
    nodeIdCounts.set(node.id, (nodeIdCounts.get(node.id) ?? 0) + 1)
  }
  for (const edge of workflow.edges) {
    edgeIdCounts.set(edge.id, (edgeIdCounts.get(edge.id) ?? 0) + 1)
  }
  for (const [nodeId, count] of nodeIdCounts) {
    if (count > 1) error(`Düğüm kimlikleri benzersiz olmalı: ${nodeId}.`, nodeId)
  }
  for (const [edgeId, count] of edgeIdCounts) {
    if (count > 1) error(`Bağlantı kimlikleri benzersiz olmalı: ${edgeId}.`)
  }

  for (const edge of workflow.edges) {
    const list = outgoing.get(edge.sourceNodeId) ?? []
    list.push(edge)
    outgoing.set(edge.sourceNodeId, list)
    if (edge.sourceNodeId === edge.targetNodeId) {
      error('Bir düğüm kendisine bağlanamaz.', edge.sourceNodeId)
    }
    if (!nodesById.has(edge.sourceNodeId) || !nodesById.has(edge.targetNodeId)) {
      const referenceNodeId = nodesById.has(edge.sourceNodeId)
        ? edge.sourceNodeId
        : nodesById.has(edge.targetNodeId)
          ? edge.targetNodeId
          : undefined
      error(`Bağlantı ${edge.id} var olmayan bir düğüme işaret ediyor.`, referenceNodeId)
    }
  }

  const starts = workflow.nodes.filter((n) => n.type === 'start')
  if (starts.length !== 1) {
    error(
      starts.length === 0
        ? 'Akışta tam olarak bir Başlangıç düğümü olmalı.'
        : 'Akışta birden fazla Başlangıç düğümü var; tam olarak bir tane olmalı.',
      starts.length > 1 ? starts[1].id : undefined,
    )
  }
  if (!workflow.nodes.some((n) => n.type === 'end')) {
    error('Akışta en az bir Bitiş düğümü olmalı.')
  }

  // Reachability from the Start node.
  const reachable = new Set<string>()
  const queue: string[] = starts.length === 1 ? [starts[0].id] : []
  while (queue.length > 0) {
    const id = queue.shift() as string
    if (reachable.has(id)) continue
    reachable.add(id)
    for (const edge of outgoing.get(id) ?? []) {
      if (nodesById.has(edge.targetNodeId)) queue.push(edge.targetNodeId)
    }
  }
  for (const node of workflow.nodes) {
    if (!reachable.has(node.id)) {
      error('Düğüm Başlangıç düğümünden ulaşılamıyor.', node.id)
    }
  }

  const roleNames = new Set(roles.map((r) => r.name))
  const formFieldsByKey = new Map<string, FormField>()
  const formFieldKeyCounts = new Map<string, number>()
  for (const node of workflow.nodes) {
    if (node.type !== 'form') continue
    for (const field of node.config.fields) {
      formFieldsByKey.set(field.key, field)
      const normalizedKey = field.key.trim().toLowerCase()
      if (normalizedKey) {
        formFieldKeyCounts.set(normalizedKey, (formFieldKeyCounts.get(normalizedKey) ?? 0) + 1)
      }
    }
  }
  for (const node of workflow.nodes) {
    const outs = outgoing.get(node.id) ?? []

    if (node.type !== 'end' && outs.length === 0) {
      error('Düğümün en az bir çıkış bağlantısı olmalı.', node.id)
    }
    if ((node.type === 'start' || node.type === 'form') && outs.length > 1) {
      error('Başlangıç ve Form düğümlerinin tam olarak bir çıkış bağlantısı olmalı.', node.id)
    }
    if (node.type === 'end' && outs.length > 0) {
      error('Bitiş düğümünün çıkış bağlantısı olamaz.', node.id)
    }

    if (node.type === 'form') {
      const duplicateKeys = new Set<string>()
      for (const field of node.config.fields) {
        const normalizedKey = field.key.trim().toLowerCase()
        if (normalizedKey && (formFieldKeyCounts.get(normalizedKey) ?? 0) > 1) {
          duplicateKeys.add(field.key)
        }
      }
      if (duplicateKeys.size > 0) {
        const keys = [...duplicateKeys].join(', ')
        error(
          `${duplicateKeys.size === 1 ? 'Form alanı anahtarı' : 'Form alanı anahtarları'} akış genelinde benzersiz olmalı: ${keys}.`,
          node.id,
        )
      }

      const fieldsByKey = new Map(
        node.config.fields.map((field) => [field.key, field] as const),
      )
      for (const field of node.config.fields) {
        const structuredIssue=structuredFieldIssue(node.config.fields,field) ?? eventIssue(node.config.fields,field)
        if (structuredIssue) error(field.label+' — '+structuredIssue,node.id)
        if (field.requiredIf && (field.required || field.requiredAbove ||
            !validFieldRule(node.config.fields,field,field.requiredIf))) {
          error(field.label+' için zorunluluk koşulunu kontrol edin.',node.id)
        }
        if ((field.visibleIf && !validFieldRule(node.config.fields,field,field.visibleIf)) ||
            (field.reviewIf && (field.fill || !validFieldRule(node.config.fields,field,field.reviewIf)))) {
          error(field.label+' için görünürlük ve onay kurallarını kontrol edin.',node.id)
        }
        if(field.type==='grid'){
          const problem=gridIssue(field.grid,field.lookupId)
          if(problem)error(problem,node.id)
        }
        if (field.requiredAbove) {
          const { key, threshold } = field.requiredAbove
          const source = fieldsByKey.get(key)
          if (field.computed || source?.type !== 'number' || source === field || source.visibleIf ||
              !Number.isFinite(threshold) || threshold < 0) {
            error(field.label + ' için zorunluluk koşulunu kontrol edin.', node.id)
          }
        }
        if (!field.computed) continue
        if (field.type !== 'number') {
          error(`Hesaplanan alan sayı tipinde olmalı: ${field.key}`, node.id)
        } else if (field.computed.op === 'formula') {
          const message=formulaIssue(node.config.fields,field)
          if(message)error(message,node.id)
        } else if (field.computed.op === 'sumLines') {
          const source = fieldsByKey.get(field.computed.operands[0])
          const column=field.computed.column
          const valid=column ? source?.type==='grid' && source.grid?.some(c=>c.key===column && numeric(c)) : source?.type==='lines'
          if (!valid || source?.visibleIf || field.computed.operands.length !== 1) {
            error(field.label + ' için detay tablosunu kontrol edin.', node.id)
          }
        } else if (
          field.computed.op !== 'multiply' ||
          field.computed.operands.length !== 2 ||
          field.computed.operands.some((operand) => operand.trim() === '')
        ) {
          error(`Hesaplanan alan kuralı geçersiz: ${field.key}`, node.id)
        } else {
          const sourcesValid = field.computed.operands.every((operand) => {
            const source = fieldsByKey.get(operand)
            return source?.type === 'number' && !source.computed
          })
          if (!sourcesValid) {
            error(
              `Hesaplanan alanın kaynak alanları mevcut sayı girişleri olmalı: ${field.key}`,
              node.id,
            )
          }
        }
      }
    }

    if (node.type === 'condition') {
      const { group } = node.config
      if (group && (!['all', 'any'].includes(group.mode) || !group.rules.length || group.rules.length > 9)) {
        error('Koşul grubunda toplam 2 ile 10 arasında kural bulunmalı.', node.id)
      }
      for (const rule of [node.config.rule, ...(group?.rules ?? [])]) {
        const fieldKey = rule.field.trim()
        const referencedField = formFieldsByKey.get(fieldKey)
        if (!fieldKey) {
          error('Koşul alanı boş olamaz.', node.id)
        } else if (!referencedField) {
          error(`Koşul tanımlı bir form alanına işaret etmeli: ${fieldKey}.`, node.id)
        }
        if (!CONDITION_OPERATORS.has(rule.operator)) {
          error(`Koşul operatörü desteklenmiyor: ${rule.operator}.`, node.id)
        }
        if (typeof rule.value === 'string' && rule.value.trim() === '') {
          error('Koşul değeri boş olamaz.', node.id)
        }
        if (NUMERIC_CONDITION_OPERATORS.has(rule.operator)) {
          if (toNumber(rule.value) === null) {
            error('Sayısal koşul operatörleri için değer geçerli bir sayı olmalı.', node.id)
          }
          if (referencedField && referencedField.type !== 'number') {
            error('Sayısal koşul operatörleri sayı tipindeki bir form alanına bağlanmalı.', node.id)
          }
        }
      }

      const labelled = outs.filter(isLabelled)
      for (const edge of outs) {
        if (!isLabelled(edge)) {
          error('Koşul düğümünün her çıkış dalı etiketlenmeli.', node.id)
        }
      }
      const otherwiseBranches = labelled.filter(
        (edge) => labelOf(edge) === OTHERWISE_LABEL,
      )
      const matchBranches = labelled.filter(
        (edge) => labelOf(edge) !== OTHERWISE_LABEL,
      )
      if (matchBranches.length !== 1) {
        error('Koşul düğümünün tam olarak bir eşleşme dalı olmalı.', node.id)
      }
      if (otherwiseBranches.length === 0) {
        warning(
          'Koşul düğümünde otherwise fallback dalı yok; eşleşmeyen talepler yürütme sırasında başarısız olur.',
          node.id,
        )
      } else if (otherwiseBranches.length > 1) {
        error(
          'Koşul düğümünün birden fazla otherwise fallback dalı var; tam olarak bir tane olmalı.',
          node.id,
        )
      }
    }

    if (node.type==='automation'){
      const issue=automationIssue(node,workflow,outs)
      if(issue) error(issue,node.id)
    }
    if ((node.type==='timer' || node.type==='notify') && outs.length!==1) {
      error('Zamanlayıcı ve bildirim adımlarının birer çıkışı olmalı.',node.id)
    }
    if (node.type === 'sql' && outs.length !== 1) error('SQL adımının bir çıkışı olmalı.',node.id)
    if (node.type === 'approval') {
      if (outs.length > 1) {
        error('Onay düğümünün tam olarak bir çıkış bağlantısı olmalı.', node.id)
      }
      const group = [node.config.role,...node.config.parallel??[]]
      if (new Set(group).size!==group.length || node.config.parallel?.some(r=>!roleNames.has(r))) {
        error('Paralel onay için farklı ve geçerli roller seçin.',node.id)
      }
      const { routing, supervisor, quorum, firstResponse } = node.config
      if (quorum !== undefined && (!Number.isInteger(quorum) || quorum < 2 || quorum > group.length || firstResponse)) {
        error('Gerekli onay sayısı seçilen rol sayısıyla uyumlu olmalı.',node.id)
      }
      if (routing && supervisor) error('Tek bir otomatik atama yöntemi seçin.',node.id)
      if (group.length>1 && (routing || supervisor || node.config.editable?.length)) {
        error('Paralel adımda kişisel atama ve eşzamanlı alan düzenlemesi kullanılamaz.',node.id)
      }
      if (node.config.editable?.some(key=>!formFieldsByKey.has(key) || formFieldsByKey.get(key)?.computed || formFieldsByKey.get(key)?.fill || formFieldsByKey.get(key)?.type==='lookup')) {
        error('Düzenleme izni verilen alanları kontrol edin.',node.id)
      }
      if(node.config.actions?.some(a=>a.requiredRole && !roleNames.has(a.requiredRole)))
        error('Özel işlem için geçerli bir ek rol seçin.',node.id)
      const issue=actionIssue(node.config.actions??[],Array.from(formFieldsByKey.values()),group.length>1)
      if(issue)error(issue,node.id)
      if(ambiguousEnglish(node.config))error('İngilizce karar düğmelerine farklı adlar verin.',node.id)
      const captions = [...(node.config.actions??[]).map(a=>a.label),node.config.approveLabel || 'Onayla',node.config.rejectLabel || 'Reddet',node.config.returnLabel].filter(Boolean)
      if (new Set(captions).size!==captions.length) error('Karar düğmelerine farklı adlar verin.',node.id)
      const role = node.config.role
      if (!role || !roleNames.has(role)) {
        error(
          `Onay düğümü tanımsız bir role işaret ediyor: ${role || '(boş)'}.`,
          node.id,
        )
      }
    }
  }

  return issues
}

function decimalPlacesOf(value: number): number | null {
  const str = String(value)
  if (/e/i.test(str)) return null // exponent notation — outside the demo range
  const dot = str.indexOf('.')
  return dot === -1 ? 0 : str.length - dot - 1
}

/**
 * Exact decimal multiplication, rounded half-up to 2 decimals (kuruş).
 * Operands are converted to integer-scaled decimal form so binary float
 * error never enters the result: 3 × 3333.33 = 9999.99 exactly, never
 * 9999.989999999998. Returns null for non-finite or out-of-range input.
 */
export function multiplyExact(a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  const scaleA = decimalPlacesOf(a)
  const scaleB = decimalPlacesOf(b)
  if (scaleA === null || scaleB === null) return null

  const intA = Math.round(a * 10 ** scaleA)
  const intB = Math.round(b * 10 ** scaleB)
  if (!Number.isSafeInteger(intA) || !Number.isSafeInteger(intB)) return null
  const product = intA * intB
  if (!Number.isSafeInteger(product)) return null
  const scale = scaleA + scaleB
  if (scale <= 2) return product / 10 ** scale

  // Round half-up to kuruş using exact integer arithmetic (sign-aware).
  const divisor = 10 ** (scale - 2)
  const sign = product < 0 ? -1 : 1
  const abs = Math.abs(product)
  const quotient = Math.floor(abs / divisor)
  const remainder = abs - quotient * divisor
  const rounded = remainder * 2 >= divisor ? quotient + 1 : quotient
  return (rounded * sign) / 100
}

/** Numeric comparison scaled to 6 decimals — currency-safe (spec: no float drift). */
const NUMERIC_SCALE = 1_000_000

function scaled(value: number): number {
  return Math.round(value * NUMERIC_SCALE) / NUMERIC_SCALE
}

/** Coerce a form value to a finite number; numeric strings accepted. */
export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/**
 * Evaluate a Condition rule against Request.formData. Numeric operands are
 * compared at 6-decimal precision so money thresholds (e.g. ₺10.000) never
 * drift on floating-point error.
 */
export function evaluateCondition(
  rule: ConditionRule,
  formData: FormValues,
): boolean {
  const raw = formData[rule.field]
  const left = toNumber(raw)
  const right = toNumber(rule.value)

  if (rule.operator === 'contains') {
    return String(raw ?? '').includes(String(rule.value))
  }

  if (left === null || right === null) {
    // Non-numeric operands only make sense for eq/neq.
    if (rule.operator === 'eq') return raw === rule.value
    if (rule.operator === 'neq') return raw !== rule.value
    return false
  }

  const a = scaled(left)
  const b = scaled(right)
  switch (rule.operator) {
    case 'eq':
      return a === b
    case 'neq':
      return a !== b
    case 'gt':
      return a > b
    case 'gte':
      return a >= b
    case 'lt':
      return a < b
    case 'lte':
      return a <= b
    default:
      return false
  }
}

export function evaluateRules({ rule, group }: ConditionConfig, data: FormValues) {
  const results = [rule, ...(group?.rules ?? [])].map(item => evaluateCondition(item, data))
  return {
    results,
    matched: group?.mode === 'any' ? results.some(Boolean) : results.every(Boolean),
  }
}

/**
 * Pick the outgoing edge a Condition node takes. `otherwise` (case-insensitive)
 * is the default branch for non-matches; any other label is a match branch and
 * the first one wins when the rule holds. Only the node's own outgoing edges
 * are candidates — labels elsewhere in the graph never leak into routing.
 */
export function selectConditionBranch(
  edges: Edge[],
  sourceNodeId: string,
  matched: boolean,
): Edge | undefined {
  const outgoing = outgoingEdges(edges, sourceNodeId).filter(isLabelled)
  if (matched) {
    return (
      outgoing.find((e) => labelOf(e) !== OTHERWISE_LABEL) ??
      outgoing.find((e) => labelOf(e) === OTHERWISE_LABEL)
    )
  }
  return outgoing.find((e) => labelOf(e) === OTHERWISE_LABEL)
}

export function nodeById(
  snapshot: { nodes: WorkflowNode[] },
  id: string | null,
): WorkflowNode | undefined {
  if (!id) return undefined
  return snapshot.nodes.find((n) => n.id === id)
}

export function outgoingEdges(edges: Edge[], nodeId: string): Edge[] {
  return edges.filter((e) => e.sourceNodeId === nodeId)
}

/** All fields declared by the workflow's Form nodes, in node order. */
export function formFieldsOf(workflow: {
  nodes: WorkflowNode[]
}): FormField[] {
  return workflow.nodes.flatMap((node) =>
    node.type === 'form' ? node.config.fields : [],
  )
}

/** Deep-freeze a workflow snapshot so in-flight executions are immutable. */
export function freezeSnapshot<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      freezeSnapshot((value as Record<string, unknown>)[key])
    }
    Object.freeze(value)
  }
  return value
}

function randomId(prefix: string): string {
  const uuid =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  return `${prefix}-${uuid}`
}

export function nextEventId(): string {
  return randomId('evt')
}

export function nextEntityId(prefix: 'req' | 'exec' | 'node' | 'edge'): string {
  return randomId(prefix)
}

/** Keys of all fields consumed as operands by computed fields — these are
 * strictly-positive numeric inputs. Shared by the engine and the form UI. */
export function computedOperandKeys(fields: FormField[]): Set<string> {
  const keys = new Set<string>()
  for (const field of fields) {
    if (field.computed?.op !== 'multiply') continue
    for (const key of field.computed.operands) keys.add(key)
  }
  return keys
}

/** Live value of a computed field from raw form input, or null while operands are invalid. */
export function computedFormFieldValue(
  field: FormField,
  values: FormValues,
  fields:FormField[]=[],
): number | null {
  if(field.computed?.op==='formula'){
    // Never read a derived input supplied by the client. Resolve prior
    // computations once in field order, including table and formula totals.
    const row:Record<string,string>={}
    for(const source of fields){
      if(source.type!=='number' || source.visibleIf)continue
      let value:number|null
      if(source.computed?.op==='formula'){
        try {
          value=Number(calculate(source.computed.expression,formulaSources(fields,source.key),row))
        }catch{ value=null }
      } else value=source.computed ? computedFormFieldValue(source,values) : toNumber(values[source.key])
      if(source.key===field.key)return value
      row[source.key]=value===null ? String(source.computed?'':values[source.key]??'') : String(value)
    }
    return null
  }
  if (field.computed?.op === 'sumLines') {
    const raw=String(values[field.computed.operands[0]] ?? '')
    if(field.computed.column){
      try { return sumColumn(rowsOf(raw),field.computed.column) } catch { return null }
    }
    return lineTotal(raw)
  }
  if (!field.computed || field.computed.op !== 'multiply') return null
  const operands = field.computed.operands.map((key) =>
    toNumber(String(values[key] ?? '').trim()),
  )
  if (operands.some((value) => value === null || (value as number) <= 0)) return null
  return multiplyExact(operands[0] as number, operands[1] as number)
}

export function isRequired(field: FormField, fields: FormField[], values: FormValues) {
  if (field.type === 'date') {
    if (field.dateFrom && String(values[field.dateFrom] ?? '').trim()) return true
    if (fields.some(end => end.dateFrom === field.key && fieldVisible(end,values) && String(values[end.key] ?? '').trim())) return true
  }
  if (field.requiredIf && !field.required) return matchesRule(field.requiredIf, values)
  if (field.required || !field.requiredAbove) return field.required
  const { key, threshold } = field.requiredAbove
  const source = fields.find(f => f.key === key)
  const value = source?.computed ? computedFormFieldValue(source, values,fields) : toNumber(values[key])
  return value !== null && value > threshold
}

/** User-facing validation for raw form input; submission still revalidates defensively. */
export function validateFormValues(
  fields: FormField[],
  values: Record<string, string>,
): Record<string, string> {
  const errors: Record<string, string> = {}
  const operandKeys = computedOperandKeys(fields)
  for (const field of fields) {
    if(field.computed?.op==='formula' && computedFormFieldValue(field,values,fields)===null){
      errors[field.key]=field.label+' hesaplanamadı. Sayıları ve böleni kontrol edin.'
    }
    if (field.computed || !fieldVisible(field,values)) continue
    const required = isRequired(field, fields, values)
    const raw = (values[field.key] ?? '').trim()
    if (field.type === 'number') {
      if (raw === '') {
        if (required) errors[field.key] = `${field.label} zorunludur.`
        continue
      }
      const parsed = toNumber(raw)
      if (field.money && !/^\d+(\.\d{1,2})?$/.test(raw)) errors[field.key]='En fazla iki ondalık basamak girin.'
      else if (parsed === null) {
        errors[field.key] = `${field.label} geçerli bir sayı olmalı.`
      } else if (parsed < 0) {
        errors[field.key] = `${field.label} negatif olamaz.`
      } else if (parsed === 0 && operandKeys.has(field.key)) {
        errors[field.key] = `${field.label} sıfırdan büyük olmalı.`
      } else {
        const issue = numericWidgetIssue(field, parsed)
        if (issue) errors[field.key] = issue
      }
      continue
    }
    const issue = inputIssue({ ...field, required }, raw)
    if (issue) errors[field.key] = issue
    else if (reversedRange(field, values)) errors[field.key] = field.label+' başlangıçtan önce olamaz.'
  }
  return {...submitGuards(fields,values),...errors}
}

// ---------------------------------------------------------------------------
// Execution engine — pure state transitions over AppState.
// ---------------------------------------------------------------------------

export interface PendingApproval {
  executionId: string
  requestId: string
  nodeId: string
  role: string
  workflowId: string
  /** When the execution parked on this approval node. */
  deadline?: number
  parkedAt: string
}

/**
 * Validate + normalize submitted form values against the workflow's Form
 * node fields. Number fields must be finite, non-negative numbers (numeric
 * strings are coerced); required fields must be present. Computed fields are
 * derived by the engine with exact decimal arithmetic — a manually supplied
 * value is never trusted: a mismatch is rejected, an absent one is computed.
 * Throws on violation — the request UI calls the same domain validation through the service first.
 */
export function normalizeFormData(
  workflow: Workflow,
  input: FormValues,
): FormValues {
  const fields = formFieldsOf(workflow)
  const problems: string[] = []
  const normalized: FormValues = {}

  // Pass 1: plain (non-computed) fields.
  for (const field of fields) {
    if (field.computed || !fieldVisible(field,input)) continue
    const raw = input[field.key]
    const empty =
      raw === undefined ||
      raw === null ||
      (typeof raw === 'string' && raw.trim() === '')

    if (field.type === 'number') {
      if (empty) {
        if (field.required) problems.push(`${field.key} zorunludur`)
        continue
      }
      const num = toNumber(raw)
      if (num === null || num < 0 || (field.money && !/^\d+(\.\d{1,2})?$/.test(String(raw)))) {
        problems.push(`${field.key} geçerli bir sayı olmalıdır`)
        continue
      }
      const issue = numericWidgetIssue(field, num)
      if (issue) problems.push(issue)
      normalized[field.key] = num
      continue
    }

    if (empty) {
      if (field.required) problems.push(`${field.key} zorunludur`)
      continue
    }
    const text = String(raw).trim()
    if(field.type!=='grid' && text.length>4096)problems.push(field.label+' çok uzun.')
    const issue = inputIssue(field, text)
    if (issue) problems.push(issue)
    normalized[field.key] = field.type==='grid' && !issue ? checkGrid(field.grid??[],text) : text
  }

  // Pass 2: computed fields — derived from normalized operands. The supplied
  // value is dropped up front so no unverified input can leak through.
  for (const field of fields) {
    if (!field.computed) continue
    delete normalized[field.key]
    if (field.computed.op === 'sumLines' || field.computed.op==='formula') {
      const total = computedFormFieldValue(field, normalized,fields)
      if (total === null) {
        if (field.required || field.computed.op==='formula') problems.push(field.label + ' hesaplanamadı')
        continue
      }
      const supplied = input[field.key]
      if (supplied !== undefined && supplied !== '' && toNumber(supplied) !== total) {
        problems.push(field.label + ' hesaplanan değerle uyuşmuyor')
      }
      normalized[field.key] = total
      continue
    }
    if (field.computed.op !== 'multiply') {
      problems.push(`${field.key} hesaplanamadı`)
      continue
    }
    const operands = field.computed.operands.map((key) => toNumber(normalized[key]))
    if (operands.some((v) => v === null)) {
      if (field.required) problems.push(`${field.key} hesaplanamadı`)
      continue
    }

    // Operands of a multiplication must be strictly positive — a zero or
    // negative quantity/price makes the derived total meaningless.
    let operandProblem = false
    for (const [index, key] of field.computed.operands.entries()) {
      if ((operands[index] as number) <= 0) {
        const label = fields.find((f) => f.key === key)?.label ?? key
        problems.push(`${label} sıfırdan büyük olmalıdır`)
        operandProblem = true
      }
    }
    if (operandProblem) continue

    const computed = multiplyExact(operands[0] as number, operands[1] as number)
    if (computed === null) {
      problems.push(`${field.key} hesaplanamadı`)
      continue
    }
    const rawSupplied = input[field.key]
    const suppliedEmpty =
      rawSupplied === undefined || rawSupplied === null || rawSupplied === ''
    if (!suppliedEmpty) {
      const supplied = toNumber(rawSupplied)
      if (supplied === null) {
        problems.push(`${field.key} geçerli bir sayı olmalıdır`)
        continue
      }
      if (supplied !== computed) {
        problems.push(`${field.key} hesaplanan değerle uyuşmuyor`)
        continue
      }
    }
    normalized[field.key] = computed
  }

  // Validate conditional requirements against the authoritative totals.
  for (const field of fields) {
    if (!fieldVisible(field, normalized)) continue
    if (reversedRange(field,normalized)) problems.push(field.label+' başlangıçtan önce olamaz.')
    if ((field.type==='date' || field.requiredAbove || field.requiredIf) && !field.required &&
        normalized[field.key] === undefined && isRequired(field, fields, normalized)) {
      problems.push(field.label + ' zorunludur')
    }
  }
  problems.push(...Object.values(submitGuards(fields,normalized)))
  if (problems.length > 0) {
    throw new Error(`Geçersiz talep formu: ${problems.join('; ')}`)
  }
  return normalized
}

function makeEvent(
  executionId: string,
  seq: number,
  type: HistoryEventType,
  actor: string,
  nodeId: string | undefined,
  data: Record<string, unknown> | undefined,
  at: string,
): HistoryEvent {
  return {
    id: nextEventId(),
    executionId,
    seq,
    type,
    nodeId,
    actor,
    data,
    at,
  }
}

function eventSequencer(
  historyEvents: HistoryEvent[],
  executionId: string,
): () => number {
  let seq = historyEvents.filter((e) => e.executionId === executionId).length
  return () => {
    seq += 1
    return seq
  }
}

/**
 * Advance an Execution until it parks on an Approval node, reaches an End
 * node, or fails. Mutates the passed working copies; appends HistoryEvents.
 * `enterNodeId` is the node to enter next (Start node on submit, the target
 * of an Approval node's outgoing edge after a decision). The transition cap
 * is cumulative per Execution — prior `node-entered` events count toward it,
 * so a loop that parks and resumes still cannot exceed MAX_NODE_TRANSITIONS.
 */
function advanceExecution(
  execution: Execution,
  request: Request,
  historyEvents: HistoryEvent[],
  enterNodeId: string,
): void {
  const snapshot = execution.workflowSnapshot
  const seq = eventSequencer(historyEvents, execution.id)
  let transitions = historyEvents.filter(
    (e) => e.executionId === execution.id && e.type === 'node-entered',
  ).length

  const touch = () => {
    execution.updatedAt = new Date().toISOString()
  }
  const record = (
    type: HistoryEventType,
    actor: string,
    nodeId?: string,
    data?: Record<string, unknown>,
  ) => {
    historyEvents.push(
      makeEvent(execution.id, seq(), type, actor, nodeId, data, new Date().toISOString()),
    )
  }
  const fail = (nodeId: string | null, reason: string) => {
    execution.status = 'failed'
    execution.currentNodeId = nodeId ?? execution.currentNodeId
    request.status = 'failed'
    record('failed', 'system', nodeId ?? undefined, { error: reason })
    touch()
  }

  let nextIdToEnter: string | null = enterNodeId
  while (nextIdToEnter !== null && execution.status === 'running') {
    const node = nodeById(snapshot, nextIdToEnter)
    if (!node) {
      fail(execution.currentNodeId, 'Bilinmeyen düğüm')
      return
    }
    transitions += 1
    if (transitions > MAX_NODE_TRANSITIONS) {
      fail(node.id, 'Düğüm geçiş sınırı aşıldı')
      return
    }

    execution.currentNodeId = node.id
    let eventData: Record<string, unknown> | undefined
    let conditionBranch: Edge | undefined
    if (node.type === 'condition') {
      const { matched, results } = evaluateRules(node.config, request.formData)
      conditionBranch = selectConditionBranch(snapshot.edges, node.id, matched)
      eventData = {
        matched,
        ...(node.config.group ? { results } : {}),
        branch: conditionBranch?.label ?? null,
      }
    }
    if(node.type==='notify') eventData={message:node.config.message}
    record('node-entered', 'system', node.id, eventData)

    switch (node.type) {
      case 'notify':
      case 'start':
      case 'form': {
        const next = outgoingEdges(snapshot.edges, node.id)[0]
        if (!next) {
          fail(node.id, 'Çıkış bağlantısı yok')
          return
        }
        execution.steps.push(node.id)
        nextIdToEnter = next.targetNodeId
        break
      }
      case 'condition': {
        if (!conditionBranch) {
          fail(node.id, 'Koşulun eşleşen ve varsayılan dalı yok')
          return
        }
        execution.steps.push(node.id)
        nextIdToEnter = conditionBranch.targetNodeId
        break
      }
      case 'automation':
      case 'timer':
      case 'sql':
      case 'approval': {
        // Park: the node stays out of `steps` until a decision completes it.
        touch()
        return
      }
      case 'end': {
        execution.steps.push(node.id)
        execution.status = 'approved'
        request.status = 'approved'
        record('completed', 'system', node.id)
        touch()
        return
      }
    }
  }

  touch()
}

export function restartAfterCorrection(state:AppState,execution:Execution,request:Request,actor:Persona,values:FormValues) {
  const graph=execution.workflowSnapshot
  const start=graph.nodes.find(n=>n.type==='start')
  if (!start || !execution.returned || execution.status!=='running' || actor.id!==request.ownerId) {
    throw new Error('Düzeltme beklenmiyor.')
  }
  const previous=request.formData
  request.formData=normalizeFormData({...graph,id:request.workflowId,name:'',createdAt:request.createdAt},values)
  const changed=Array.from(new Set([...Object.keys(previous),...Object.keys(request.formData)]))
    .filter(key=>previous[key]!==request.formData[key])
  execution.returned=false
  delete execution.variables
  delete execution.delegateId
  delete execution.votes
  const event=makeEvent(execution.id,eventSequencer(state.historyEvents,execution.id)(),'corrected',actor.name,
    execution.currentNodeId??undefined,{changed},new Date().toISOString())
  event.actorId=actor.id
  state.historyEvents.push(event)
  advanceExecution(execution,request,state.historyEvents,start.id)
}

export function finishAutomation(state:AppState, execution:Execution, result:{
  outcome:string
  edgeId?:string
  value?:Variable
  stop?:'failed'|'rejected'|'cancelled'
}) {
  const request=state.requests.find(r=>r.id===execution.requestId)
  const node=nodeById(execution.workflowSnapshot,execution.currentNodeId)
  if (!request || execution.status!=='running' || node?.type!=='automation')throw new Error('Geçersiz işlem konumu.')
  const seq=eventSequencer(state.historyEvents,execution.id)
  execution.updatedAt=new Date().toISOString()
  if(result.stop){
    execution.status=request.status=result.stop
    state.historyEvents.push(makeEvent(execution.id,seq(),result.stop,'system',node.id,
      {error:result.outcome},execution.updatedAt))
    return
  }
  const edges=outgoingEdges(execution.workflowSnapshot.edges,node.id)
  const edge=result.edgeId ? edges.find(e=>e.id===result.edgeId) : edges.length===1 ? edges[0] : undefined
  if(!edge)throw new Error('İşlem çıkışı bulunamadı.')
  if(result.value!==undefined)execution.variables={...execution.variables,['var:'+node.id]:result.value}
  state.historyEvents.push(makeEvent(execution.id,seq(),'automated','system',node.id,
    {outcome:result.outcome},execution.updatedAt))
  execution.steps.push(node.id)
  advanceExecution(execution,request,state.historyEvents,edge.targetNodeId)
}

export function resumeTimer(state: AppState, execution: Execution, now: number): boolean {
  if (execution.status !== 'running') return false
  const node = nodeById(execution.workflowSnapshot, execution.currentNodeId)
  if (node?.type !== 'timer' || Date.parse(execution.updatedAt) + node.config.minutes * 60000 > now) return false
  const request = state.requests.find(r => r.id === execution.requestId)
  const next = outgoingEdges(execution.workflowSnapshot.edges, node.id)[0]
  if (!request || !next) throw new Error('Invalid timer position')
  const seq = eventSequencer(state.historyEvents, execution.id)
  state.historyEvents.push(makeEvent(execution.id, seq(), 'timer-fired', 'system', node.id,
    { minutes: node.config.minutes }, new Date().toISOString()))
  execution.steps.push(node.id)
  advanceExecution(execution, request, state.historyEvents, next.targetNodeId)
  return true
}

export function finishSql(state:AppState, execution:Execution, success:boolean, operation:string) {
  const node = nodeById(execution.workflowSnapshot,execution.currentNodeId)
  const request = state.requests.find(r=>r.id===execution.requestId)
  if (execution.status!=='running' || node?.type!=='sql' || !request) throw new Error('Geçersiz SQL adımı.')
  const next = outgoingEdges(execution.workflowSnapshot.edges,node.id)[0]
  const seq = eventSequencer(state.historyEvents,execution.id)
  execution.updatedAt = new Date().toISOString()
  if (!success || !next) {
    execution.status = request.status = 'failed'
    state.historyEvents.push(makeEvent(execution.id,seq(),'failed','system',node.id,
      {error:'SQL işlemi doğrulanamadı. Tekrar göndermeden önce hedef kaydı kontrol edin.'},execution.updatedAt))
    return
  }
  state.historyEvents.push(makeEvent(execution.id,seq(),'sql-written','system',node.id,{operation},execution.updatedAt))
  execution.steps.push(node.id)
  advanceExecution(execution,request,state.historyEvents,next.targetNodeId)
}

export function submitRequest(
  state: AppState,
  input: SubmitRequestInput,
): { state: AppState; request: Request } {
  const workflow = state.workflows.find((w) => w.id === input.workflowId)
  if (!workflow) {
    throw new Error(`Workflow bulunamadı: ${input.workflowId}`)
  }
  const issues = validateWorkflow(workflow, state.roles)
  const blockingIssues = issues.filter((issue) => issue.severity === 'error')
  if (blockingIssues.length > 0) {
    throw new Error(
      `Workflow "${workflow.name}" geçersiz: ${blockingIssues
        .map((i) => i.message)
        .join('; ')}`,
    )
  }
  const formData = normalizeFormData(workflow, input.formData)

  const startNode = workflow.nodes.find((n) => n.type === 'start')
  if (!startNode) {
    throw new Error(`Workflow "${workflow.name}" Başlangıç düğümü içermiyor`)
  }

  const now = new Date().toISOString()
  const request: Request = {
    id: nextEntityId('req'),
    workflowId: workflow.id,
    formData,
    status: 'in-progress',
    createdAt: now,
  }
  const execution: Execution = {
    id: nextEntityId('exec'),
    requestId: request.id,
    workflowId: workflow.id,
    workflowSnapshot: freezeSnapshot({
      ...(workflow.printLayout ? { printLayout: structuredClone(workflow.printLayout) } : {}),
      nodes: structuredClone(workflow.nodes),
      edges: structuredClone(workflow.edges),
    }),
    currentNodeId: null,
    steps: [],
    status: 'running',
    createdAt: now,
    updatedAt: now,
  }

  const historyEvents: HistoryEvent[] = [
    makeEvent(execution.id, 1, 'submitted', input.actor.name, undefined, undefined, now),
  ]
  advanceExecution(execution, request, historyEvents, startNode.id)

  return {
    state: {
      ...state,
      requests: [...state.requests, request],
      executions: [...state.executions, execution],
      historyEvents: [...state.historyEvents, ...historyEvents],
    },
    request,
  }
}

function findParkedApproval(
  state: AppState,
  executionId: string,
): { execution: Execution; request: Request; node: ApprovalNodeRef } {
  const execution = state.executions.find((e) => e.id === executionId)
  if (!execution) {
    throw new Error(`Execution bulunamadı: ${executionId}`)
  }
  if (execution.status !== 'running') {
    throw new Error(
      `Execution ${executionId} karar beklemiyor (durum: ${execution.status}).`,
    )
  }
  const node = nodeById(execution.workflowSnapshot, execution.currentNodeId)
  if (!node || node.type !== 'approval') {
    throw new Error('Execution bir Onay düğümünde park halinde değil.')
  }
  const request = state.requests.find((r) => r.id === execution.requestId)
  if (!request) {
    throw new Error(`Execution ${executionId} için talep bulunamadı.`)
  }
  return { execution, request, node }
}

type ApprovalNodeRef = Extract<WorkflowNode, { type: 'approval' }>

function decisionData(
  decision: 'approved' | 'rejected',
  comment?: string,
): Record<string, unknown> {
  const trimmed = comment?.trim()
  return trimmed ? { decision, comment: trimmed } : { decision }
}

interface DecisionContext {
  node: ApprovalNodeRef
  nextExecution: Execution
  nextRequest: Request
  historyEvents: HistoryEvent[]
  seq: () => number
}

/**
 * Shared decision preamble: parked-approval lookup, role check, and the
 * working copies both approve and reject build on.
 */
function beginDecision(
  state: AppState,
  input: DecisionInput,
): DecisionContext {
  const { execution, request, node } = findParkedApproval(state, input.executionId)
  const role = pendingRoles(execution,node).find(r=>input.actor.role===r || input.actor.roles?.includes(r))
  if (!role || execution.returned || request.ownerId===input.actor.id || execution.votes?.some(v=>v.actor===input.actor.id)) {
    throw new Error(
      `${input.actor.name} bu onayı veremez: düğüm ${node.config.role} rolünü gerektiriyor.`,
    )
  }
  const assignee=execution.coverage&&execution.coverage.ends<=Date.now()?execution.coverage.person:execution.delegateId
  if (assignee && assignee !== input.actor.id && !overdue(execution.updatedAt, Date.now(), node.config.deadline)) {
    throw new Error('Bu onay başka bir kullanıcıya devredildi.')
  }
  return {
    node: {...node, config: {...node.config, role}},
    nextExecution: { ...execution, delegateId: undefined, steps: [...execution.steps] },
    nextRequest: { ...request },
    historyEvents: [...state.historyEvents],
    seq: eventSequencer(state.historyEvents, execution.id),
  }
}

function commitDecision(
  state: AppState,
  ctx: DecisionContext,
): { state: AppState; execution: Execution } {
  return {
    state: {
      ...state,
      requests: state.requests.map((r) =>
        r.id === ctx.nextRequest.id ? ctx.nextRequest : r,
      ),
      executions: state.executions.map((e) =>
        e.id === ctx.nextExecution.id ? ctx.nextExecution : e,
      ),
      historyEvents: ctx.historyEvents,
    },
    execution: ctx.nextExecution,
  }
}

export function approveExecution(
  state: AppState,
  input: DecisionInput,
): { state: AppState; execution: Execution } {
  const ctx = beginDecision(state, input)
  const { nextExecution, nextRequest, node } = ctx

  const keys = Object.keys(input.edits ?? {})
  if (keys.length) {
    const fields = formFieldsOf(nextExecution.workflowSnapshot)
    const values = { ...nextRequest.formData }
    for (const key of keys) {
      const field = fields.find(f => f.key === key)
      if (!field || !reviewable(field,nextRequest.formData,node.config.editable)) {
        throw new Error('Bu alanı değiştirme yetkiniz yok.')
      }
      if(field.type==='grid')checkReview(field.grid??[],String(values[key]??''),String(input.edits![key]))
      values[key] = input.edits![key]
    }
    for(const f of fields) {
      if (Object.hasOwn(nextRequest.formData,f.key) && !fieldVisible(f, values) && !reviewable(f,nextRequest.formData,node.config.editable))
        throw new Error('Bu değişiklik kilitli bir alanın değerini siler.')
      if (f.computed) delete values[f.key]
    }
    nextRequest.formData = normalizeFormData({ ...nextExecution.workflowSnapshot, id: nextRequest.workflowId, name: '', createdAt: nextRequest.createdAt }, values)
    const title = fields.find(f=>f.type==='text' && nextRequest.formData[f.key])
    nextRequest.title = title ? String(nextRequest.formData[title.key]) : undefined
  }
  const custom = node.config.actions?.find(a=>a.code===input.code)
  if(input.code!==undefined && (!custom || node.config.parallel?.length))throw new Error('Bu adımda geçersiz işlem.')
  if(custom?.requiredRole && !hasRole(input.actor,custom.requiredRole))throw new Error('Bu işlem için ek rol gerekiyor.')
  if(custom?.reason && !input.comment?.trim())throw new Error('Bu işlem için gerekçe zorunludur.')
  if(custom?.required.some(k=>!String(nextRequest.formData[k]??'').trim()))throw new Error('İşlem için zorunlu alanları doldurun.')
  if(node.config.actions?.length)nextExecution.variables={...nextExecution.variables,['action:'+node.id]:custom?.code??'approve'}
  ctx.historyEvents.push(
    makeEvent(
      nextExecution.id,
      ctx.seq(),
      'approved',
      input.actor.name,
      node.id,
      { ...decisionData('approved', input.comment), ...(custom ? {code:custom.code,actionLabel:custom.label} : {}), ...(node.config.parallel?.length ? {role:node.config.role} : {}), ...(keys.length ? { changed: keys } : {}) },
      new Date().toISOString(),
    ),
  )

  if (node.config.parallel?.length && !node.config.firstResponse) {
    const votes = [...nextExecution.votes??[], {role:node.config.role,actor:input.actor.id}]
    if (votes.length < (node.config.quorum ?? 1 + node.config.parallel.length)) {
      nextExecution.votes = votes
      return commitDecision(state,ctx)
    }
  }
  delete nextExecution.votes
  nextExecution.steps.push(node.id)
  const next = outgoingEdges(nextExecution.workflowSnapshot.edges, node.id)[0]
  if (!next) {
    nextExecution.status = 'failed'
    nextRequest.status = 'failed'
    ctx.historyEvents.push(
      makeEvent(
        nextExecution.id,
        ctx.seq(),
        'failed',
        'system',
        node.id,
        { error: 'Onay düğümünün çıkış bağlantısı yok' },
        new Date().toISOString(),
      ),
    )
  } else {
    advanceExecution(nextExecution, nextRequest, ctx.historyEvents, next.targetNodeId)
  }
  nextExecution.updatedAt = new Date().toISOString()

  return commitDecision(state, ctx)
}

export function rejectExecution(
  state: AppState,
  input: DecisionInput,
): { state: AppState; execution: Execution } {
  const ctx = beginDecision(state, input)
  const comment = input.comment?.trim() ?? ''
  if (comment === '') {
    throw new Error('Reddetme açıklaması zorunludur.')
  }
  const { nextExecution, nextRequest, node } = ctx

  nextExecution.steps.push(node.id)
  nextExecution.status = 'rejected'
  nextExecution.updatedAt = new Date().toISOString()
  nextRequest.status = 'rejected'
  ctx.historyEvents.push(
    makeEvent(
      nextExecution.id,
      ctx.seq(),
      'rejected',
      input.actor.name,
      node.id,
      decisionData('rejected', comment),
      new Date().toISOString(),
    ),
  )

  return commitDecision(state, ctx)
}

function pendingRoles(e:Execution,node:ApprovalNodeRef) {
  return [node.config.role,...node.config.parallel??[]].filter(r=>!e.votes?.some(v=>v.role===r))
}

export function overdue(parkedAt: string, now = Date.now(), hours = 24) {
  return now - Date.parse(parkedAt) >= hours * 60 * 60 * 1000
}

/** Pending approvals derived from running Executions parked on Approval nodes. */
export function listPendingApprovals(
  state: AppState,
  role?: string,
  actorId?: string,
  roles = state.personas.find(p => p.id === actorId)?.roles,
): PendingApproval[] {
  const pending: PendingApproval[] = []
  const owned = actorId ? new Set(state.requests.filter(r=>r.ownerId===actorId).map(r=>r.id)) : undefined
  const now = Date.now()
  for (const execution of state.executions) {
    if (execution.status !== 'running') continue
    const node = nodeById(execution.workflowSnapshot, execution.currentNodeId)
    if (!node || node.type !== 'approval') continue
    if (execution.returned || execution.votes?.some(v=>v.actor===actorId)) continue
    const choices=pendingRoles(execution,node).filter(r=>role===undefined || r===role || roles?.includes(r))
    if (!choices.length) continue
    if (owned?.has(execution.requestId)) continue
    const assignee=execution.coverage&&execution.coverage.ends<=now?execution.coverage.person:execution.delegateId
    if (actorId && assignee && assignee !== actorId && !overdue(execution.updatedAt, now, node.config.deadline)) continue
    for (const selected of (actorId ? choices.slice(0,1) : choices)) pending.push({
      executionId: execution.id,
      requestId: execution.requestId,
      nodeId: node.id,
      role: selected,
      ...(node.config.deadline ? {deadline:node.config.deadline}:{}),
      workflowId: execution.workflowId,
      parkedAt: execution.updatedAt,
    })
  }
  return pending.sort((a, b) => Number(overdue(b.parkedAt, now,b.deadline)) - Number(overdue(a.parkedAt, now,a.deadline)))
}

export function lastExecutionEventId(state:AppState,executionId:string){
  for(let i=state.historyEvents.length-1;i>=0;i--){
    const event=state.historyEvents[i]
    if(event.executionId===executionId)return event.id
  }
}

/** Name of the persona who submitted a request (its `submitted` event actor). */
export function requestSubmitter(
  state: AppState,
  requestId: string,
): string | null {
  const execution = state.executions.find((e) => e.requestId === requestId)
  if (!execution) return null
  const submitted = state.historyEvents.find(
    (e) => e.executionId === execution.id && e.type === 'submitted',
  )
  return submitted?.actor ?? null
}
