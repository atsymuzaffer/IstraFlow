/**
 * IstraFlow domain model — spec §Domain model, GLOSSARY.md.
 *
 * Framework-free: no React, no DOM APIs. The service layer and UI adapters
 * consume these types; a real backend can replace the service later (ADR-0001).
 */

export type NodeType = 'start' | 'form' | 'condition' | 'approval' | 'end' | 'sql' | 'timer' | 'notify' | 'automation'

export interface Position {
  x: number
  y: number
}

interface NodeBase {
  id: string
  position: Position
  label?: string
}

export interface StartNode extends NodeBase {
  type: 'start'
}

export interface EndNode extends NodeBase {
  type: 'end'
}

export type FormFieldType = typeof import('./fields.ts').FIELD_TYPES[number]

/**
 * Derivation rule for a computed form field: the engine calculates the value
 * from other fields and never trusts a manually supplied one. `multiply`
 * uses exact decimal arithmetic (kuruş precision, no float drift).
 */
export type ComputedFieldRule =
  | { op: 'formula'; expression:string }
  | { op: 'multiply'; operands: [string, string] }
  | { op: 'sumLines'; operands: [string]; column?:string }

export interface FieldCondition {
  key: string
  operator?: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte'
  value: string
}

export interface FieldAccess {
  viewRoles?: string[]
  editRoles?: string[]
}

export interface FormEvent {
  when: 'open' | 'change' | 'button' | 'submit'
  action: 'message' | 'clear' | 'load' | 'block'
  source?: string
  condition?: FieldCondition
  message?: string
  captionEn?: string
  caption?: string
}

export interface FormField extends FieldAccess {
  labelEn?: string
  helpEn?: string
  placeholderEn?: string
  events?: FormEvent[]
  tools?: Partial<Record<'add' | 'copy' | 'delete' | 'import' | 'export', boolean>>
  grid?: import('./grid.ts').GridColumn[]
  tab?: string
  fill?: { from: string; column: string }
  section?: string
  /** Legacy flag for forms created before the responsive grid. */
  half?: boolean
  span?: number
  tabletSpan?: number
  phoneSpan?: 6 | 12
  framed?: boolean
  widget?: import('./widgets.ts').Widget
  newRow?: boolean
  help?: string
  placeholder?: string
  requiredIf?: FieldCondition
  mask?: string
  dateFrom?: string
  money?: boolean
  requiredAbove?: { key: string; threshold: number }
  visibleIf?: FieldCondition
  reviewIf?: FieldCondition
  choices?: string[]
  lookupId?: string
  parents?: string[]
  key: string
  label: string
  type: FormFieldType
  required: boolean
  /** When set, the field is derived by the engine and read-only in the UI. */
  computed?: ComputedFieldRule
}

export interface FormNode extends NodeBase {
  type: 'form'
  config: { fields: FormField[] }
}

export type ConditionOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'

export interface ConditionRule {
  field: string
  operator: ConditionOperator
  value: string | number
}

export interface ConditionConfig {
  rule: ConditionRule
  /** Optional peers of the original rule, combined in one flat group. */
  group?: { mode: 'all' | 'any'; rules: ConditionRule[] }
}

export interface ConditionNode extends NodeBase {
  type: 'condition'
  config: ConditionConfig
}

export interface ApprovalConfig {
  approveEn?: string
  rejectEn?: string
  returnEn?: string
  actions?:import('./automation.ts').ReviewAction[]
  role: string
  returnLabel?: string
  approveLabel?: string
  rejectLabel?: string
  editable?: string[]
  routing?: 'department' | 'branch'
  quorum?: number
  supervisor?: boolean
  parallel?: string[]
  firstResponse?: boolean
  reminder?: number
  deadline?: number
}

export interface ApprovalNode extends NodeBase {
  type: 'approval'
  /** Role name this node targets (e.g. "Manager"). */
  config: ApprovalConfig
}

export interface SqlNode extends NodeBase {
  type: 'sql'
  config: import('./mutation.ts').Mutation
}

export interface TimerNode extends NodeBase {
  type: 'timer'
  config: { minutes: number }
}

export interface NotificationNode extends NodeBase {
  type: 'notify'
  config: { message: string }
}

export interface AutomationNode extends NodeBase {
  type:'automation'
  config:import('./automation.ts').Automation
}

export type WorkflowNode =
  | AutomationNode
  | TimerNode
  | NotificationNode
  | SqlNode
  | StartNode
  | FormNode
  | ConditionNode
  | ApprovalNode
  | EndNode

/**
 * Edge between two nodes. `label` is the branch key for Condition outgoing
 * edges ('match' | 'otherwise' | custom branch keys).
 */
export interface Edge {
  id: string
  sourceNodeId: string
  targetNodeId: string
  label?: string
}

export interface Workflow {
  printLayout?: import('./print.ts').PrintLayout
  folder?: string
  audience?: {roles:string[];branch:string;department:string}
  lifecycle?: 'active' | 'draft' | 'archived'
  familyId?: string
  version?: number
  id: string
  name: string
  description?: string
  nodes: WorkflowNode[]
  edges: Edge[]
  createdAt: string
}

export type FormValues = Record<string, string | number>

/**
 * Mirrors the owning Execution's lifecycle: `in-progress` while running,
 * `approved`/`rejected` on a decision outcome, `failed` when the execution
 * dies of a system error (no matching branch, transition cap) rather than
 * a human decision.
 */
export type RequestStatus = 'in-progress' | 'approved' | 'rejected' | 'failed' | 'cancelled'

export interface Request {
  lookupLabels?: Record<string, string>
  title?: string
  ownerId?: string
  sourceId?: string
  id: string
  workflowId: string
  formData: FormValues
  status: RequestStatus
  createdAt: string
}

export type ExecutionStatus = 'running' | 'approved' | 'rejected' | 'failed' | 'cancelled'

/** Immutable copy of the workflow graph taken at submission time. */
export interface WorkflowSnapshot {
  printLayout?: import('./print.ts').PrintLayout
  nodes: WorkflowNode[]
  edges: Edge[]
}

export interface Execution {
  parent?: {executionId:string;nodeId:string;name:string;wait:boolean}
  variables?:Record<string,import('./automation.ts').Variable>
  coverage?: {node:string; plan:string; recipient:string; person:string; ends:number}
  delegateId?: string
  returned?: boolean
  votes?: {role:string;actor:string}[]
  id: string
  requestId: string
  workflowId: string
  workflowSnapshot: WorkflowSnapshot
  currentNodeId: string | null
  /** Ordered ids of completed nodes. */
  steps: string[]
  status: ExecutionStatus
  createdAt: string
  updatedAt: string
}

export interface Role {
  id: string
  name: string
}

/** Demo-only stand-in for an authenticated user; `role` is the Role name. */
export interface Persona {
  department?:string
  branch?:string
  roles?: string[]
  permissions?: import('./access.ts').Permission[]
  id: string
  name: string
  role: string
}

export type HistoryEventType =
  | 'automated'
  | 'returned'
  | 'corrected'
  | 'timer-fired'
  | 'sql-written'
  | 'cancelled'
  | 'claimed'
  | 'delegated'
  | 'attached'
  | 'commented'
  | 'submitted'
  | 'node-entered'
  | 'approved'
  | 'rejected'
  | 'completed'
  | 'failed'

export interface HistoryEvent {
  actorId?: string
  id: string
  executionId: string
  seq: number
  type: HistoryEventType
  nodeId?: string
  /** Persona name or 'system'. */
  actor: string
  data?: Record<string, unknown>
  at: string
}

/** Persisted domain state — single source of truth lives in the service layer. */
export interface AppState {
  workflows: Workflow[]
  requests: Request[]
  executions: Execution[]
  personas: Persona[]
  roles: Role[]
  historyEvents: HistoryEvent[]
}
