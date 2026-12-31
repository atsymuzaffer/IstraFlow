import { validSpan } from './layout.ts'
import { supportsWidget } from './widgets.ts'
import { eventIssue } from './formEvents.ts'
import { structuredFieldIssue, validMask } from './structuredInput.ts'
import { insertStep } from './placement.ts'
import { gridIssue, numeric } from './grid.ts'
import { FIELD_TYPES, formulaIssue, validFieldRule } from './fields.ts'
import { CONDITION_BRANCH_KEYS } from './branches.ts'
import { seedAppState } from './seed.ts'
import {
  approveExecution,
  CONDITION_OPERATORS,
  computedFormFieldValue,
  formFieldsOf,
  listPendingApprovals,
  NUMERIC_CONDITION_OPERATORS,
  nextEntityId,
  nodeById,
  rejectExecution,
  requestSubmitter,
  submitRequest as submitRequestEngine,
  toNumber,
  validateFormValues,
  validateWorkflow as validateWorkflowGraph,
  type PendingApproval,
} from './engine.ts'
import type {
  AppState,
  ConditionRule,
  ConditionConfig,
  Edge,
  Execution,
  FormField,
  FormValues,
  HistoryEvent,
  NodeType,
  Persona,
  Position,
  Request,
  Role,
  Workflow,
  WorkflowNode,
} from './types.ts'

/**
 * API-shaped service layer (ADR-0001): all domain behavior and persistence go
 * through this interface. Framework-free — no React/DOM imports — so a real
 * backend can replace the implementation without touching the UI.
 *
 * The MVP implementation keeps browser persistence, seed data, graph editing,
 * node configuration, and workflow execution behind this seam.
 */

export const STORAGE_KEY = 'istraflow:state:v1'
/**
 * Disaster-recovery copy of the last payload that failed hydration
 * (version mismatch, corrupt JSON, malformed shape). Reseeding never
 * destroys user data silently — the orphaned raw envelope is preserved
 * here so it can be inspected or migrated manually.
 */
export const ORPHANED_BACKUP_KEY = 'istraflow:state:orphaned-backup'
// v2: computed form fields + failed request status — older envelopes reseed.
const STORAGE_VERSION = 2

/** Minimal storage contract — satisfied by `window.localStorage` and test fakes. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export interface ValidationIssue {
  /** Errors block submission; warnings surface risky but executable topology. */
  severity: 'error' | 'warning'
  /** Node the issue belongs to, when applicable. */
  nodeId?: string
  message: string
}

export type ConfigurationIssueTarget =
  | 'workflow'
  | 'node'
  | 'label'
  | 'approval-role'
  | 'form-field-key'
  | 'form-field-label'
  | 'form-field-type'
  | 'computed-rule'
  | 'condition-group'
  | 'condition-field'
  | 'condition-operator'
  | 'condition-value'
  | 'condition-branch'
  | 'condition-branches'

export interface ConfigurationIssue {
  target: ConfigurationIssueTarget
  /** Draft field index for form-field targets. */
  index?: number
  /** Outgoing edge id for branch targets. */
  edgeId?: string
  message: string
}

export interface SubmitRequestInput {
  mailId?: string
  submissionId?: string
  correctionId?: string
  sourceId?: string
  workflowId: string
  formData: FormValues
  actor: Persona
}

export interface DecisionInput {
  code?:string
  executionId: string
  actor: Persona
  comment?: string
  edits?: FormValues
}

export interface AddWorkflowNodeInput {
  edgeId?: string
  workflowId: string
  type: NodeType
  position: Position
}

export interface MoveWorkflowNodeInput {
  workflowId: string
  nodeId: string
  position: Position
}

export interface RemoveWorkflowNodeInput {
  workflowId: string
  nodeId: string
}

export interface AddWorkflowEdgeInput {
  workflowId: string
  sourceNodeId: string
  targetNodeId: string
  /** Branch key for Condition outgoing edges ('match', 'otherwise', or custom). */
  label?: string
}

export interface RemoveWorkflowEdgeInput {
  workflowId: string
  edgeId: string
}

export interface ConditionBranchConfiguration {
  edgeId: string
  /** Machine branch key stored on Edge.label; `otherwise` is the fallback. */
  label: string
}

interface ConfigureWorkflowNodeBase {
  workflowId: string
  nodeId: string
  label: string
}

/** Atomic type-aware node configuration write used by the designer panel. */
export type ConfigureWorkflowNodeInput =
  | (ConfigureWorkflowNodeBase & { type: 'start' | 'end' })
  | (ConfigureWorkflowNodeBase & { type: 'form'; fields: FormField[] })
  | (ConfigureWorkflowNodeBase & {
      type: 'condition'
      group?: ConditionConfig['group']
      rule: ConditionRule
      branches: ConditionBranchConfiguration[]
    })
  | (ConfigureWorkflowNodeBase & { type:'automation';config:import('./automation.ts').Automation })
  | (ConfigureWorkflowNodeBase & { type:'timer'; minutes:number })
  | (ConfigureWorkflowNodeBase & { type:'notify'; message:string })
  | (ConfigureWorkflowNodeBase & { type: 'sql' } & import('./mutation.ts').Mutation)
  | (ConfigureWorkflowNodeBase & { type: 'approval' } & import('./types.ts').ApprovalConfig)

/**
 * Read model for the request detail surface. It joins the append-only history
 * and immutable execution snapshot without mutating or reinterpreting them.
 */
export interface RequestDetailReadModel {
  request: Request
  execution?: Execution
  workflow?: Workflow
  currentNode?: WorkflowNode
  submitter: string | null
  history: HistoryEvent[]
}

export interface WorkflowService {
  /** Hydrate domain state from storage; reseeds when missing/corrupt. */
  loadState(): AppState
  /** Current in-memory domain state. */
  getState(): AppState
  /** Persist a full domain state snapshot (every mutation writes through). */
  saveState(state: AppState): void
  /** Adopt a newer envelope written by another tab/service instance. */
  syncFromStorage(): boolean
  /** True when the last persistence write could not be completed. */
  isPersistenceDegraded(): boolean
  /** Subscribe to state commits; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void

  // --- Workflow graph editing ---
  addWorkflowNode(input: AddWorkflowNodeInput): WorkflowNode
  moveWorkflowNode(input: MoveWorkflowNodeInput): WorkflowNode
  removeWorkflowNode(input: RemoveWorkflowNodeInput): void
  addWorkflowEdge(input: AddWorkflowEdgeInput): Edge
  retargetWorkflowEdge(input: RemoveWorkflowEdgeInput & { targetNodeId: string }): Edge
  removeWorkflowEdge(input: RemoveWorkflowEdgeInput): void

  // --- Workflow node configuration ---
  /** Non-mutating structured validation used for inline panel feedback. */
  validateWorkflowNodeConfiguration(input: ConfigureWorkflowNodeInput): ConfigurationIssue[]
  configureWorkflowNode(input: ConfigureWorkflowNodeInput): WorkflowNode

  // --- Workflow execution engine ---
  validateWorkflow(workflow: Workflow): ValidationIssue[]
  /** User-facing validation for raw request form input, keyed by form field. */
  validateRequestFormValues(
    workflowId: string,
    values: Record<string, string>,
  ): Record<string, string>
  /** Live exact-decimal preview for a computed form field; null while invalid. */
  previewComputedFormField(
    workflowId: string,
    fieldKey: string,
    values: Record<string, string>,
  ): number | null
  submitRequest(input: SubmitRequestInput): Request
  approve(input: DecisionInput): Execution
  reject(input: DecisionInput): Execution
  /** Pending approvals derived from Executions parked on Approval nodes. */
  listPendingApprovals(role?: string, actorId?: string): PendingApproval[]
  /** Request detail read model, or undefined when the request does not exist. */
  getRequestDetail(requestId: string): RequestDetailReadModel | undefined
}

interface PersistedEnvelope {
  version: number
  /** Monotonic write marker used to detect cross-tab overwrites. */
  revision?: number
  state: AppState
}

const FORM_FIELD_TYPES = new Set<string>(FIELD_TYPES)
const REQUEST_STATUSES = new Set(['in-progress', 'approved', 'rejected', 'failed', 'cancelled'])
const EXECUTION_STATUSES = new Set(['running', 'approved', 'rejected', 'failed', 'cancelled'])
const HISTORY_EVENT_TYPES = new Set([
  'automated','returned','corrected',
  'timer-fired',
  'sql-written',
  'attached',
  'claimed',
  'delegated',
  'commented',
  'cancelled',
  'submitted',
  'node-entered',
  'approved',
  'rejected',
  'completed',
  'failed',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPosition(value: unknown): boolean {
  if (!isRecord(value)) return false
  return Number.isFinite(value.x) && Number.isFinite(value.y)
}

function isComputedRule(value: unknown): boolean {
  if (!isRecord(value)) return false
  if(value.op==='formula')return typeof value.expression==='string' && value.expression.length<=160
  return (
    Array.isArray(value.operands) &&
    ((value.op === 'multiply' && value.operands.length === 2) ||
      (value.op === 'sumLines' && value.operands.length === 1)) &&
    value.operands.every((operand) => typeof operand === 'string')
  )
}

function isFormField(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.key === 'string' &&
    typeof value.label === 'string' &&
    typeof value.type === 'string' &&
    FORM_FIELD_TYPES.has(value.type) &&
    (value.type !== 'grid' || (Array.isArray(value.grid) && value.grid.every(isRecord))) &&
    (value.type !== 'lookup' || typeof value.lookupId === 'string') &&
    ((value.type !== 'select' && value.type !== 'radio' && value.type !== 'multi') || (Array.isArray(value.choices) && value.choices.every(item => typeof item === 'string'))) &&
    (value.span === undefined || validSpan(value.span)) &&
    (value.tabletSpan === undefined || validSpan(value.tabletSpan)) &&
    (value.phoneSpan === undefined || value.phoneSpan === 6 || value.phoneSpan === 12) &&
    (value.framed === undefined || typeof value.framed === 'boolean') &&
    (value.widget === undefined || supportsWidget(value.type, value.widget)) &&
    (value.newRow === undefined || typeof value.newRow === 'boolean') &&
    (value.help === undefined || typeof value.help === 'string') &&
    (value.placeholder === undefined || typeof value.placeholder === 'string') &&
    (value.dateFrom === undefined || typeof value.dateFrom === 'string') &&
    (value.mask === undefined || (typeof value.mask === 'string' && validMask(value.mask))) &&
    (value.requiredIf === undefined || (isRecord(value.requiredIf) && typeof value.requiredIf.key === 'string' && typeof value.requiredIf.value === 'string')) &&
    typeof value.required === 'boolean' &&
    (value.computed === undefined || isComputedRule(value.computed))
  )
}

function isRule(rule: unknown) {
  return isRecord(rule) && typeof rule.field === 'string' &&
    typeof rule.operator === 'string' && CONDITION_OPERATORS.has(rule.operator) &&
    (typeof rule.value === 'string' || typeof rule.value === 'number')
}

function isWorkflowNode(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (
    typeof value.id !== 'string' ||
    !isPosition(value.position) ||
    (value.label !== undefined && typeof value.label !== 'string')
  ) {
    return false
  }

  switch (value.type) {
    case 'start':
    case 'end':
      return true
    case 'form':
      return (
        isRecord(value.config) &&
        Array.isArray(value.config.fields) &&
        value.config.fields.every(isFormField)
      )
    case 'condition':
      return (
        isRecord(value.config) &&
        isRule(value.config.rule) &&
        (value.config.group === undefined || (
          isRecord(value.config.group) &&
          (value.config.group.mode === 'all' || value.config.group.mode === 'any') &&
          Array.isArray(value.config.group.rules) && value.config.group.rules.length >= 1 &&
          value.config.group.rules.length <= 9 && value.config.group.rules.every(isRule)
        ))
      )
    case 'automation':
      return isRecord(value.config) && ['fork','read','route','set','http'].includes(String(value.config.kind))
    case 'timer':
      return isRecord(value.config) && typeof value.config.minutes==='number' &&
        Number.isInteger(value.config.minutes) && value.config.minutes>=1 && value.config.minutes<=525600
    case 'notify':
      return isRecord(value.config) && typeof value.config.message==='string' &&
        !!value.config.message.trim() && value.config.message.length<=500
    case 'sql':
      return isRecord(value.config) && typeof value.config.statement === 'string' && typeof value.config.connection === 'string'
    case 'approval':
      return isRecord(value.config) && typeof value.config.role === 'string'
    default:
      return false
  }
}

function isWorkflowEdge(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.sourceNodeId === 'string' &&
    typeof value.targetNodeId === 'string' &&
    (value.label === undefined || typeof value.label === 'string')
  )
}

function isWorkflowSnapshot(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    Array.isArray(value.nodes) &&
    value.nodes.every(isWorkflowNode) &&
    Array.isArray(value.edges) &&
    value.edges.every(isWorkflowEdge)
  )
}

function isFormValues(value: unknown): boolean {
  if (!isRecord(value)) return false
  return Object.values(value).every(
    (entry) => typeof entry === 'string' || typeof entry === 'number',
  )
}

function isEnvelope(value: unknown): value is PersistedEnvelope {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return v.version === STORAGE_VERSION && 'state' in v
}

export function isAppState(value: unknown): value is AppState {
  if (typeof value !== 'object' || value === null) return false
  const s = value as Record<string, unknown>
  const checkedGraphs=new Set<unknown>()
  return (
    Array.isArray(s.workflows) &&
    s.workflows.every(isWorkflow) &&
    Array.isArray(s.requests) &&
    s.requests.every(isRequest) &&
    Array.isArray(s.executions) &&
    s.executions.every(e=>isExecution(e,checkedGraphs)) &&
    Array.isArray(s.personas) &&
    s.personas.every(isPersona) &&
    Array.isArray(s.roles) &&
    s.roles.every(isRole) &&
    Array.isArray(s.historyEvents) &&
    s.historyEvents.every(isHistoryEvent)
  )
}

function isPersona(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Record<string, unknown>
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.role === 'string'
  )
}

function isRole(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return typeof r.id === 'string' && typeof r.name === 'string'
}

function isWorkflow(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.createdAt === 'string' &&
    (value.description === undefined || typeof value.description === 'string') &&
    Array.isArray(value.nodes) &&
    value.nodes.every(isWorkflowNode) &&
    Array.isArray(value.edges) &&
    value.edges.every(isWorkflowEdge)
  )
}

function isRequest(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.workflowId === 'string' &&
    isFormValues(value.formData) &&
    typeof value.status === 'string' &&
    REQUEST_STATUSES.has(value.status) &&
    typeof value.createdAt === 'string'
  )
}

function isExecution(value: unknown, checkedGraphs:Set<unknown>): boolean {
  if (!isRecord(value)) return false
  if (!checkedGraphs.has(value.workflowSnapshot)) {
    if (!isWorkflowSnapshot(value.workflowSnapshot)) return false
    checkedGraphs.add(value.workflowSnapshot)
  }
  return (
    typeof value.id === 'string' &&
    typeof value.requestId === 'string' &&
    typeof value.workflowId === 'string' &&
    (typeof value.currentNodeId === 'string' || value.currentNodeId === null) &&
    Array.isArray(value.steps) &&
    value.steps.every((step) => typeof step === 'string') &&
    typeof value.status === 'string' &&
    EXECUTION_STATUSES.has(value.status) &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string'
  )
}

function isHistoryEvent(value: unknown): boolean {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.executionId === 'string' &&
    typeof value.seq === 'number' &&
    Number.isFinite(value.seq) &&
    typeof value.type === 'string' &&
    HISTORY_EVENT_TYPES.has(value.type) &&
    (value.nodeId === undefined || typeof value.nodeId === 'string') &&
    typeof value.actor === 'string' &&
    (value.data === undefined || isRecord(value.data)) &&
    typeof value.at === 'string'
  )
}

function assertFinitePosition(position: Position): void {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    throw new Error('Düğüm konumu geçerli sayılardan oluşmalı.')
  }
}

function createGraphNode(type: NodeType, position: Position): WorkflowNode {
  const id = nextEntityId('node')
  switch (type) {
    case 'start':
      return { id, type, label: 'Başlangıç', position }
    case 'form':
      return { id, type, label: 'Yeni form', position, config: { fields: [] } }
    case 'condition':
      return {
        id,
        type,
        label: 'Yeni koşul',
        position,
        config: { rule: { field: 'total', operator: 'gte', value: 0 } },
      }
    case 'automation':
      return {id,type,label:'Süreç işlemi',position,config:{kind:'fork',branches:[]}}
    case 'timer':
      return { id, type, label: 'Zamanlayıcı', position, config: { minutes: 60 } }
    case 'notify':
      return { id, type, label: 'Bildirim', position, config: { message:'Talebiniz bir sonraki aşamaya geçti.' } }
    case 'sql':
      return { id, type, label: 'SQL değiştirici', position, config: { connection: '', statement: '' } }
    case 'approval':
      return {
        id,
        type,
        label: 'Yeni onay',
        position,
        config: { role: 'Manager' },
      }
    case 'end':
      return { id, type, label: 'Bitiş', position }
  }
}

/**
 * Infer a branch key when the designer connects a Condition without choosing
 * a branch yet. The first branch is the match path, the second the fallback;
 * Users can rename and refine them in the configuration panel.
 */
function conditionBranchKind(label: string | undefined): 'match' | 'otherwise' {
  return label?.trim().toLowerCase() === CONDITION_BRANCH_KEYS.otherwise
    ? 'otherwise'
    : 'match'
}

function inferredEdgeLabel(
  workflow: Workflow,
  sourceNodeId: string,
  explicitLabel?: string,
): string | undefined {
  const explicit = explicitLabel?.trim()
  if (explicit) return explicit
  const source = workflow.nodes.find((node) => node.id === sourceNodeId)
  if (source?.type !== 'condition') return undefined

  const outgoing = workflow.edges.filter((edge) => edge.sourceNodeId === sourceNodeId)
  const labels = outgoing.map((edge) => edge.label?.trim().toLowerCase() ?? '')
  const hasMatch = labels.some(
    (label) => label !== '' && label !== CONDITION_BRANCH_KEYS.otherwise,
  )
  const hasOtherwise = labels.some((label) => label === CONDITION_BRANCH_KEYS.otherwise)
  if (!hasMatch) return CONDITION_BRANCH_KEYS.match
  if (!hasOtherwise) return CONDITION_BRANCH_KEYS.otherwise
  return CONDITION_BRANCH_KEYS.match
}

type ConditionConfigurationInput = Extract<
  ConfigureWorkflowNodeInput,
  { type: 'condition' }
>
type FormConfigurationInput = Extract<ConfigureWorkflowNodeInput, { type: 'form' }>

interface ConfigurationAnalysis {
  issues: ConfigurationIssue[]
  configuration: ConfigureWorkflowNodeInput
}

function analyzeFormFields(input: FormConfigurationInput): {
  issues: ConfigurationIssue[]
  fields: FormField[]
} {
  const issues: ConfigurationIssue[] = []
  const keyCounts = new Map<string, number>()
  for (const field of input.fields) {
    const key = field.key.trim().toLowerCase()
    if (!key) continue
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1)
  }
  const analyzedFields = input.fields.map((field, index) => {
    const key = field.key.trim()
    const label = field.label.trim()
    if (!key) {
      issues.push({
        target: 'form-field-key',
        index,
        message: 'Form alanı anahtarı boş olamaz.',
      })
    }
    if (!label) {
      issues.push({
        target: 'form-field-label',
        index,
        message: `Form alanı etiketi boş olamaz: ${key}`,
      })
    }
    if (!FORM_FIELD_TYPES.has(field.type)) {
      issues.push({
        target: 'form-field-type',
        index,
        message: `Form alanı tipi desteklenmiyor: ${key}`,
      })
    }
    if (key && (keyCounts.get(key.toLowerCase()) ?? 0) > 1) {
      issues.push({
        target: 'form-field-key',
        index,
        message: 'Form alanı anahtarları benzersiz olmalı.',
      })
    }

    const normalized: FormField = {
      key,
      label,
      type: field.type,
      required: field.required === true,
    }
    if(field.labelEn?.trim()) normalized.labelEn=field.labelEn.trim()
    if(field.helpEn?.trim()) normalized.helpEn=field.helpEn.trim()
    if(field.placeholderEn?.trim()) normalized.placeholderEn=field.placeholderEn.trim()
    if (field.viewRoles) normalized.viewRoles = [...field.viewRoles]
    if (field.editRoles) normalized.editRoles = [...field.editRoles]
    if (field.events?.length) normalized.events = structuredClone(field.events)
    if (field.tools && field.type==='grid') normalized.tools={...field.tools}
    if (field.tab?.trim()) normalized.tab = field.tab.trim()
    if (field.fill) {
      const source = input.fields.find(f=>f.key.trim()===field.fill?.from)
      if(source?.type!=='lookup' || !['text','textarea','number','email','tel'].includes(field.type) || field.computed || !field.fill.column) {
        issues.push({target:'form-field-type',index,message:'Otomatik doldurma için SQL listesi ve sütun seçin.'})
      }
      normalized.fill={...field.fill}
    }
    const issue=structuredFieldIssue(input.fields,field) ?? eventIssue(input.fields,field)
    if (issue) issues.push({target:'form-field-type',index,message:issue})
    if (field.mask) normalized.mask=field.mask
    if (field.dateFrom) normalized.dateFrom=field.dateFrom
    if (field.span !== undefined) {
      if (!Number.isInteger(field.span) || field.span < 3 || field.span > 12)
        issues.push({target:'form-field-type',index,message:'Alan genişliği 3 ile 12 sütun arasında olmalı.'})
      normalized.span=field.span
    } else if (field.half) normalized.half=true
    if (field.tabletSpan !== undefined) normalized.tabletSpan = field.tabletSpan
    if (field.phoneSpan !== undefined) normalized.phoneSpan = field.phoneSpan
    if (field.framed) normalized.framed = true
    if (field.widget) normalized.widget = field.widget
    if (field.newRow) normalized.newRow=true
    if (field.help?.trim()) normalized.help=field.help.trim()
    if (field.placeholder?.trim()) normalized.placeholder=field.placeholder.trim()
    if (field.requiredIf) {
      if (field.required || field.requiredAbove || !validFieldRule(input.fields,field,field.requiredIf))
        issues.push({target:'form-field-type',index,message:'Zorunluluk koşulunu kontrol edin.'})
      normalized.requiredIf={...field.requiredIf}
    }
    if (field.money && field.type==='number') normalized.money=true
    if (field.section?.trim()) normalized.section=field.section.trim()
    if (field.requiredAbove && !field.required) {
      const { key: sourceKey, threshold } = field.requiredAbove
      const source = input.fields.find(f => f.key.trim() === sourceKey)
      if (!source || source === field || source.type !== 'number' || source.visibleIf ||
          field.computed || !Number.isFinite(threshold) || threshold < 0) {
        issues.push({ target: 'form-field-type', index, message: 'Zorunluluk koşulunu kontrol edin.' })
      }
      normalized.requiredAbove = { key: sourceKey, threshold }
    }
    for (const kind of ['visibleIf','reviewIf'] as const) {
      const rule = field[kind]
      if (!rule) continue
      if (!validFieldRule(input.fields,field,rule) || (kind==='reviewIf' && field.fill)) {
        issues.push({target:'form-field-type',index,message:kind==='reviewIf'?'Onay düzenleme koşulunu kontrol edin.':'Görünürlük koşulunu kontrol edin.'})
      }
      normalized[kind]={...rule}
    }
    if (field.type === 'select' || field.type==='radio' || field.type==='multi') {
      const choices = field.choices?.map(s => s.trim()).filter(Boolean) ?? []
      if (!choices.length || new Set(choices).size !== choices.length) {
        issues.push({ target: 'form-field-type', index, message: 'Benzersiz seçenekler girin.' })
      }
      normalized.choices = choices
    }
    if (field.type === 'grid') {
      const problem=gridIssue(field.grid,field.lookupId)
      if(problem)issues.push({target:'form-field-type',index,message:problem})
      normalized.grid=structuredClone(field.grid)
      normalized.lookupId=field.lookupId
    }
    if (field.type === 'lookup') {
      if (!field.lookupId) issues.push({ target: 'form-field-type', index, message: 'Veri kaynağı seçin.' })
      normalized.lookupId = field.lookupId
    }
    if (field.computed) {
      if (field.type !== 'number') {
        issues.push({
          target: 'computed-rule',
          index,
          message: `Hesaplanan alan sayı tipinde olmalı: ${key}`,
        })
      } else if (field.computed.op === 'formula') {
        normalized.computed = { op:'formula', expression:field.computed.expression.trim() }
      } else if (field.computed.op === 'sumLines') {
        normalized.computed = structuredClone(field.computed)
        normalized.money = true
      } else if (
        field.computed.op !== 'multiply' ||
        field.computed.operands.length !== 2 ||
        field.computed.operands.some((operand) => operand.trim() === '')
      ) {
        issues.push({
          target: 'computed-rule',
          index,
          message: `Hesaplanan alan kuralı geçersiz: ${key}`,
        })
      } else {
        normalized.computed = {
          op: 'multiply',
          operands: [field.computed.operands[0], field.computed.operands[1]],
        }
      }
    }
    return { field: normalized, index }
  })

  const fieldsByKey = new Map(
    analyzedFields.map(({ field }) => [field.key, field] as const),
  )
  for (const { field, index } of analyzedFields) {
    if (!field.computed) continue
    if (field.computed.op==='formula') {
      const message=formulaIssue(analyzedFields.map(entry=>entry.field),field)
      if(message) issues.push({target:'computed-rule',index,message})
      continue
    }
    if (field.computed.op === 'sumLines') {
      const source = fieldsByKey.get(field.computed.operands[0])
      const column=field.computed.column
      const valid=column ? source?.type==='grid' && source.grid?.some(c=>c.key===column && numeric(c)) : source?.type==='lines'
      if (!valid || source?.visibleIf) {
        issues.push({ target:'computed-rule', index, message:'Toplam için her zaman görünen bir detay tablosu seçin.' })
      }
      continue
    }
    const sourcesValid = field.computed.operands.every((operand) => {
      const source = fieldsByKey.get(operand)
      return source?.type === 'number' && !source.computed && !source.visibleIf
    })
    if (!sourcesValid) {
      issues.push({
        target: 'computed-rule',
        index,
        message: `Hesaplanan alanın kaynak alanları mevcut sayı girişleri olmalı: ${field.key}`,
      })
    }
  }
  return { issues, fields: analyzedFields.map(({ field }) => field) }
}

function analyzeRule(rule: ConditionRule, workflow: Workflow) {
  const issues: ConfigurationIssue[] = []
  const field = rule.field.trim()
  const formFieldsByKey = new Map(
    formFieldsOf(workflow).map((formField) => [formField.key, formField] as const),
  )
  const referencedField = formFieldsByKey.get(field)
  if (!field) {
    issues.push({ target: 'condition-field', message: 'Koşul alanı boş olamaz.' })
  } else if (!referencedField) {
    issues.push({
      target: 'condition-field',
      message: `Koşul tanımlı bir form alanına işaret etmeli: ${field}.`,
    })
  }
  if (!CONDITION_OPERATORS.has(rule.operator)) {
    issues.push({
      target: 'condition-operator',
      message: `Koşul operatörü desteklenmiyor: ${rule.operator}`,
    })
  }

  let value = rule.value
  if (typeof value === 'string') value = value.trim()
  if (value === '') {
    issues.push({ target: 'condition-value', message: 'Koşul değeri boş olamaz.' })
  }
  if (NUMERIC_CONDITION_OPERATORS.has(rule.operator)) {
    if (referencedField && referencedField.type !== 'number') {
      issues.push({
        target: 'condition-field',
        message: 'Sayısal koşul operatörleri sayı tipindeki bir form alanına bağlanmalı.',
      })
    }
    const numeric = toNumber(value)
    if (numeric === null) {
      issues.push({
        target: 'condition-value',
        message: 'Sayısal koşul operatörleri için değer geçerli bir sayı olmalı.',
      })
    } else {
      value = numeric
    }
  }

  return { issues, rule: { field, operator: rule.operator, value } }
}

function analyzeConditionConfiguration(
  input: ConditionConfigurationInput,
  workflow: Workflow,
): ConditionConfig & { issues: ConfigurationIssue[]; branches: ConditionBranchConfiguration[] } {
  const { issues, rule } = analyzeRule(input.rule, workflow)
  const group = input.group && {
    mode: input.group.mode,
    rules: input.group.rules.map((item, index) => {
      const checked = analyzeRule(item, workflow)
      for (const problem of checked.issues) {
        issues.push({ target: 'condition-group', message: (index + 2) + '. kural — ' + problem.message })
      }
      return checked.rule
    }),
  }
  if (group && (!['all', 'any'].includes(group.mode) || group.rules.length < 1 || group.rules.length > 9)) {
    issues.push({ target: 'condition-group', message: 'Koşul grubu 2 ile 10 arasında kural içermeli.' })
  }

  const outgoingIds = new Set(
    workflow.edges
      .filter((edge) => edge.sourceNodeId === input.nodeId)
      .map((edge) => edge.id),
  )
  const seenLabels = new Set<string>()
  const seenEdgeIds = new Set<string>()
  const branches = input.branches.map((branch) => {
    if (!outgoingIds.has(branch.edgeId)) {
      issues.push({
        target: 'condition-branch',
        edgeId: branch.edgeId,
        message: `Koşul dalı bu düğüme ait değil: ${branch.edgeId}`,
      })
    } else if (seenEdgeIds.has(branch.edgeId)) {
      issues.push({
        target: 'condition-branch',
        edgeId: branch.edgeId,
        message: `Koşul dalı tekrar edemez: ${branch.edgeId}`,
      })
    } else {
      seenEdgeIds.add(branch.edgeId)
    }

    const label = branch.label.trim()
    if (!label) {
      issues.push({
        target: 'condition-branch',
        edgeId: branch.edgeId,
        message: 'Dal etiketi boş olamaz.',
      })
    } else {
      const key = label.toLowerCase()
      if (seenLabels.has(key)) {
        issues.push({
          target: 'condition-branch',
          edgeId: branch.edgeId,
          message: 'Koşul dal etiketleri benzersiz olmalı.',
        })
      } else {
        seenLabels.add(key)
      }
    }
    return { edgeId: branch.edgeId, label }
  })
  if (
    seenEdgeIds.size !== outgoingIds.size ||
    [...outgoingIds].some((edgeId) => !seenEdgeIds.has(edgeId))
  ) {
    issues.push({
      target: 'condition-branches',
      message: 'Koşul dalı yapılandırması tüm giden bağlantıları içermeli.',
    })
  }

  const labelledBranches = branches.filter((branch) => branch.label !== '')
  const matchBranchCount = labelledBranches.filter(
    (branch) => branch.label.toLowerCase() !== CONDITION_BRANCH_KEYS.otherwise,
  ).length
  const otherwiseBranchCount = labelledBranches.length - matchBranchCount
  if (matchBranchCount !== 1) {
    issues.push({
      target: 'condition-branches',
      message: 'Koşul düğümünün tam olarak bir eşleşme dalı olmalı.',
    })
  }
  if (otherwiseBranchCount > 1) {
    issues.push({
      target: 'condition-branches',
      message: 'Koşul düğümünün birden fazla otherwise fallback dalı var; tam olarak bir tane olmalı.',
    })
  }

  return {
    issues,
    rule, group,
    branches,
  }
}

function analyzeNodeConfiguration(
  input: ConfigureWorkflowNodeInput,
  workflow: Workflow,
  roles: Role[],
): ConfigurationAnalysis {
  const label = input.label.trim()
  const node = workflow.nodes.find((candidate) => candidate.id === input.nodeId)
  if (!node) {
    return {
      issues: [{ target: 'node', message: `Düğüm bulunamadı: ${input.nodeId}` }],
      configuration: { ...input, label },
    }
  }
  if (node.type !== input.type) {
    return {
      issues: [{ target: 'node', message: 'Düğüm tipi yapılandırma verisiyle eşleşmiyor.' }],
      configuration: { ...input, label },
    }
  }

  const issues: ConfigurationIssue[] = []
  if (!label) {
    issues.push({ target: 'label', message: 'Düğüm adı boş olamaz.' })
  }
  if (input.type === 'approval' && input.reminder !== undefined &&
    (!Number.isInteger(input.reminder) || input.reminder < 0 || input.reminder >= (input.deadline ?? 24)*60)) {
    issues.push({target:'node',message:'Hatırlatma süresi işlem süresinden kısa olmalı.'})
  }
  if (input.type === 'approval' && !roles.some((role) => role.name === input.role)) {
    issues.push({
      target: 'approval-role',
      message: `Onay rolü tanımlı değil: ${input.role}`,
    })
  }

  let configuration: ConfigureWorkflowNodeInput
  if (input.type === 'form') {
    const analysis = analyzeFormFields(input)
    issues.push(...analysis.issues)
    configuration = {
      workflowId: input.workflowId,
      nodeId: input.nodeId,
      type: 'form',
      label,
      fields: analysis.fields,
    }
  } else if (input.type === 'condition') {
    const analysis = analyzeConditionConfiguration(input, workflow)
    issues.push(...analysis.issues)
    configuration = {
      workflowId: input.workflowId,
      nodeId: input.nodeId,
      type: 'condition',
      label,
      rule: analysis.rule,
      group: analysis.group,
      branches: analysis.branches,
    }
  } else if (input.type === 'timer') {
    if (!Number.isInteger(input.minutes) || input.minutes<1 || input.minutes>525600) {
      issues.push({target:'node',message:'Bekleme süresi 1 ile 525600 dakika arasında olmalı.'})
    }
    configuration = { ...input, label }
  } else if (input.type === 'notify') {
    if (!input.message.trim() || input.message.length>500) {
      issues.push({target:'node',message:'En fazla 500 karakterlik bir bildirim girin.'})
    }
    configuration = { ...input, label, message:input.message.trim() }
  } else if (input.type === 'sql' || input.type==='automation') {
    configuration = { ...input, label }
  } else if (input.type === 'approval') {
    configuration = {
      workflowId: input.workflowId,
      nodeId: input.nodeId,
      type: 'approval',
      label,
      role: input.role, actions:input.actions,
      approveEn:input.approveEn,rejectEn:input.rejectEn,returnEn:input.returnLabel?.trim()?input.returnEn:undefined,
      returnLabel: input.returnLabel?.trim() || undefined, firstResponse:input.firstResponse,
      routing:input.routing, quorum:input.quorum,
      approveLabel: input.approveLabel?.trim() || undefined,
      rejectLabel: input.rejectLabel?.trim() || undefined,
      editable: input.editable, supervisor: input.supervisor, parallel: input.parallel, deadline: input.deadline, reminder: input.reminder,
    }
  } else {
    configuration = {
      workflowId: input.workflowId,
      nodeId: input.nodeId,
      type: input.type,
      label,
    }
  }

  return { issues, configuration }
}

export function createWorkflowService(storage: StorageLike | null, initialState?: AppState): WorkflowService {
  const store = storage
  let state = initialState ?? seedAppState()
  let revision = 0
  let persistenceDegraded = false
  const listeners = new Set<() => void>()

  function notify(): void {
    listeners.forEach((listener) => listener())
  }

  function readRawEnvelope(): string | null {
    try {
      return store?.getItem(STORAGE_KEY) ?? null
    } catch {
      return null
    }
  }

  function backupOrphanedPayload(): void {
    const raw = readRawEnvelope()
    if (raw === null) return
    try {
      store?.setItem(ORPHANED_BACKUP_KEY, raw)
    } catch {
      // Best-effort backup; never block reseeding.
    }
  }

  function readPersistedState(): { state: AppState; revision: number } | null {
    const raw = readRawEnvelope()
    if (raw === null) return null
    try {
      const parsed: unknown = JSON.parse(raw)
      if (isEnvelope(parsed) && isAppState(parsed.state)) {
        const storedRevision =
          typeof parsed.revision === 'number' && Number.isFinite(parsed.revision)
            ? parsed.revision
            : 0
        return { state: parsed.state, revision: storedRevision }
      }
    } catch {
      // Corrupt JSON is treated as missing and repaired by loadState.
    }
    return null
  }

  function persist(next: AppState): void {
    if (!store) return
    try {
      const nextRevision = revision + 1
      const envelope: PersistedEnvelope = {
        version: STORAGE_VERSION,
        revision: nextRevision,
        state: next,
      }
      store.setItem(STORAGE_KEY, JSON.stringify(envelope))
      revision = nextRevision
      persistenceDegraded = false
    } catch {
      // Keep the session usable, but expose the durability failure to the UI.
      persistenceDegraded = true
    }
  }

  function adoptPersistedState(): boolean {
    const persisted = readPersistedState()
    // Only strictly newer revisions win: a reseeded tab restarts its counter
    // from scratch, and adopting its lower revision would regress this tab's
    // newer state. Equal or lower revisions are stale — this tab's next write
    // re-asserts its state instead.
    if (!persisted || persisted.revision <= revision) return false
    state = persisted.state
    revision = persisted.revision
    persistenceDegraded = false
    notify()
    return true
  }

  function commit(next: AppState): void {
    if (adoptPersistedState()) {
      throw new Error(
        'Veriler başka bir sekmede güncellendi; son durum yüklendi. İşlemi yeniden deneyin.',
      )
    }
    state = next
    persist(next)
    notify()
  }

  function workflowOrThrow(workflowId: string): Workflow {
    const workflow = state.workflows.find((candidate) => candidate.id === workflowId)
    if (!workflow) throw new Error(`Workflow bulunamadı: ${workflowId}`)
    return workflow
  }

  function commitWorkflow(
    workflowId: string,
    update: (workflow: Workflow) => Workflow,
  ): Workflow {
    const workflow = workflowOrThrow(workflowId)
    const updated = update(workflow)
    commit({
      ...state,
      workflows: state.workflows.map((candidate) =>
        candidate.id === workflowId ? updated : candidate,
      ),
    })
    return updated
  }

  return {
    loadState() {
      const persisted = readPersistedState()
      if (persisted) {
        state = persisted.state
        revision = persisted.revision
        persistenceDegraded = false
      } else {
        backupOrphanedPayload()
        state = seedAppState()
        revision = 0
        // Stamp the versioned key on first boot and after every reseed.
        persist(state)
      }
      notify()
      return state
    },
    getState() {
      return state
    },
    saveState(next) {
      commit(next)
    },
    syncFromStorage() {
      return adoptPersistedState()
    },
    isPersistenceDegraded() {
      return persistenceDegraded
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    addWorkflowNode(input) {
      assertFinitePosition(input.position)
      const node = createGraphNode(input.type, {
        x: input.position.x,
        y: input.position.y,
      })
      commitWorkflow(input.workflowId, (workflow) => input.edgeId
        ? insertStep(workflow,input.edgeId,node,nextEntityId('edge'))
        : { ...workflow, nodes: [...workflow.nodes, node] })
      return node
    },
    moveWorkflowNode(input) {
      assertFinitePosition(input.position)
      const existingWorkflow = workflowOrThrow(input.workflowId)
      const existingNode = existingWorkflow.nodes.find((node) => node.id === input.nodeId)
      if (!existingNode) {
        throw new Error(`Düğüm bulunamadı: ${input.nodeId}`)
      }
      const moved: WorkflowNode = {
        ...existingNode,
        position: { x: input.position.x, y: input.position.y },
      }
      commitWorkflow(input.workflowId, (workflow) => ({
        ...workflow,
        nodes: workflow.nodes.map((node) => (node.id === input.nodeId ? moved : node)),
      }))
      return moved
    },
    removeWorkflowNode(input) {
      commitWorkflow(input.workflowId, (workflow) => ({
        ...workflow,
        nodes: workflow.nodes.filter((node) => node.id !== input.nodeId),
        edges: workflow.edges.filter(
          (edge) =>
            edge.sourceNodeId !== input.nodeId && edge.targetNodeId !== input.nodeId,
        ),
      }))
    },
    addWorkflowEdge(input) {
      if (input.sourceNodeId === input.targetNodeId) {
        throw new Error('Bir düğüm kendisine bağlanamaz.')
      }
      const workflow = workflowOrThrow(input.workflowId)
      const source = workflow.nodes.find((node) => node.id === input.sourceNodeId)
      const target = workflow.nodes.find((node) => node.id === input.targetNodeId)
      if (!source || !target) {
        throw new Error('Bağlantı için seçilen düğümler bulunamadı.')
      }
      const duplicate = workflow.edges.some(
        (edge) =>
          edge.sourceNodeId === input.sourceNodeId &&
          edge.targetNodeId === input.targetNodeId,
      )
      if (duplicate) {
        throw new Error('Bu iki düğüm arasında zaten bir bağlantı var.')
      }

      const label = inferredEdgeLabel(workflow, input.sourceNodeId, input.label)
      if (source.type === 'condition') {
        const kinds = new Set(
          workflow.edges
            .filter((edge) => edge.sourceNodeId === input.sourceNodeId)
            .map((edge) => conditionBranchKind(edge.label)),
        )
        if (kinds.has('match') && kinds.has('otherwise')) {
          throw new Error('Koşul düğümünün eşleşme ve otherwise dalları zaten bağlı.')
        }
        const requested = conditionBranchKind(label)
        if (kinds.has(requested)) {
          throw new Error(
            requested === 'otherwise'
              ? 'Koşul düğümünün otherwise dalı zaten bağlı.'
              : 'Koşul düğümünün eşleşme dalı zaten bağlı.',
          )
        }
      }

      const edge: Edge = {
        id: nextEntityId('edge'),
        sourceNodeId: input.sourceNodeId,
        targetNodeId: input.targetNodeId,
        label,
      }
      commitWorkflow(input.workflowId, (current) => ({
        ...current,
        edges: [...current.edges, edge],
      }))
      return edge
    },
    retargetWorkflowEdge(input) {
      const workflow = workflowOrThrow(input.workflowId)
      const edge = workflow.edges.find(e => e.id === input.edgeId)
      if (!edge) throw new Error('Bağlantı bulunamadı.')
      const target = workflow.nodes.find(n => n.id === input.targetNodeId)
      if (!target || target.type === 'start' || target.id === edge.sourceNodeId) {
        throw new Error('Bağlantı için farklı bir hedef seçin.')
      }
      if (workflow.edges.some(e => e.sourceNodeId === edge.sourceNodeId && e.targetNodeId === target.id)) {
        throw new Error('Bu iki düğüm arasında zaten bir bağlantı var.')
      }
      // Decisions and failure routes refer to the edge ID. Update only the destination.
      const updated = { ...edge, targetNodeId: target.id }
      commitWorkflow(input.workflowId, current => ({
        ...current,
        edges: current.edges.map(e => e.id === edge.id ? updated : e),
      }))
      return updated
    },
    removeWorkflowEdge(input) {
      const workflow = workflowOrThrow(input.workflowId)
      if (!workflow.edges.some((edge) => edge.id === input.edgeId)) return
      commitWorkflow(input.workflowId, (current) => ({
        ...current,
        edges: current.edges.filter((edge) => edge.id !== input.edgeId),
      }))
    },
    validateWorkflowNodeConfiguration(input) {
      const workflow = state.workflows.find((candidate) => candidate.id === input.workflowId)
      if (!workflow) {
        return [
          {
            target: 'workflow' as const,
            message: `Workflow bulunamadı: ${input.workflowId}`,
          },
        ]
      }
      return analyzeNodeConfiguration(input, workflow, state.roles).issues
    },
    configureWorkflowNode(input) {
      const workflow = workflowOrThrow(input.workflowId)
      const analysis = analyzeNodeConfiguration(input, workflow, state.roles)
      if (analysis.issues.length > 0) {
        throw new Error(analysis.issues[0].message)
      }
      const configuration = analysis.configuration
      const branchLabels =
        configuration.type === 'condition'
          ? new Map(configuration.branches.map((branch) => [branch.edgeId, branch.label]))
          : new Map<string, string>()

      let configured: WorkflowNode | undefined
      commitWorkflow(input.workflowId, (current) => ({
        ...current,
        nodes: current.nodes.map((candidate) => {
          if (candidate.id !== input.nodeId) return candidate
          if (configuration.type === 'form' && candidate.type === 'form') {
            configured = {
              ...candidate,
              label: configuration.label,
              config: { fields: configuration.fields },
            }
            return configured
          }
          if(configuration.type==='automation' && candidate.type==='automation'){
            configured={...candidate,label:configuration.label,config:structuredClone(configuration.config)}
            return configured
          }
          if (configuration.type === 'timer' && candidate.type === 'timer') {
            configured = { ...candidate, label: configuration.label, config: { minutes: configuration.minutes } }
            return configured
          }
          if (configuration.type === 'notify' && candidate.type === 'notify') {
            configured = { ...candidate, label: configuration.label, config: { message: configuration.message } }
            return configured
          }
          if (configuration.type === 'sql' && candidate.type === 'sql') {
            configured = { ...candidate, label: configuration.label,
              config: { connection: configuration.connection, statement: configuration.statement, each:configuration.each } }
            return configured
          }
          if (configuration.type === 'approval' && candidate.type === 'approval') {
            configured = {
              ...candidate,
              label: configuration.label,
              config: { role: configuration.role,actions:configuration.actions,
                approveEn:configuration.approveEn,rejectEn:configuration.rejectEn,returnEn:configuration.returnEn, returnLabel:configuration.returnLabel, firstResponse:configuration.firstResponse,
                routing:configuration.routing, quorum:configuration.quorum, approveLabel: configuration.approveLabel, rejectLabel: configuration.rejectLabel,
                editable: configuration.editable, supervisor: configuration.supervisor, parallel: configuration.parallel, deadline: configuration.deadline, reminder: configuration.reminder },
            }
            return configured
          }
          if (configuration.type === 'condition' && candidate.type === 'condition') {
            configured = {
              ...candidate,
              label: configuration.label,
              config: { rule: configuration.rule, ...(configuration.group && { group: configuration.group }) },
            }
            return configured
          }
          configured = { ...candidate, label: configuration.label }
          return configured
        }),
        edges: current.edges.map((edge) => {
          const branchLabel = branchLabels.get(edge.id)
          return branchLabel === undefined ? edge : { ...edge, label: branchLabel }
        }),
      }))
      if (!configured) throw new Error(`Düğüm bulunamadı: ${input.nodeId}`)
      return configured
    },
    validateWorkflow(workflow) {
      return validateWorkflowGraph(workflow, state.roles)
    },
    validateRequestFormValues(workflowId, values) {
      const workflow = workflowOrThrow(workflowId)
      return validateFormValues(formFieldsOf(workflow), values)
    },
    previewComputedFormField(workflowId, fieldKey, values) {
      const workflow = workflowOrThrow(workflowId)
      const field = formFieldsOf(workflow).find((candidate) => candidate.key === fieldKey)
      return field ? computedFormFieldValue(field, values, formFieldsOf(workflow)) : null
    },
    submitRequest(input) {
      const result = submitRequestEngine(state, input)
      commit(result.state)
      return result.request
    },
    approve(input) {
      const result = approveExecution(state, input)
      commit(result.state)
      return result.execution
    },
    reject(input) {
      const result = rejectExecution(state, input)
      commit(result.state)
      return result.execution
    },
    listPendingApprovals(role, actorId) {
      return listPendingApprovals(state, role, actorId)
    },
    getRequestDetail(requestId) {
      const request = state.requests.find((candidate) => candidate.id === requestId)
      if (!request) return undefined
      const execution = state.executions.find(
        (candidate) => candidate.requestId === requestId,
      )
      return {
        request,
        execution,
        workflow: state.workflows.find(
          (candidate) => candidate.id === request.workflowId,
        ),
        currentNode: execution
          ? nodeById(execution.workflowSnapshot, execution.currentNodeId)
          : undefined,
        submitter: requestSubmitter(state, requestId),
        history: execution
          ? state.historyEvents
              .filter((event) => event.executionId === execution.id)
              .sort((a, b) => a.seq - b.seq)
          : [],
      }
    },
  }
}
