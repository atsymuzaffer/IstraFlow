import type {
  AppState,
  ApprovalNode,
  ConditionNode,
  Edge,
  EndNode,
  FormNode,
  Persona,
  Role,
  StartNode,
  WorkflowNode,
} from './types.ts'

/** Fixed timestamp for seeded entities — deterministic across boots and tests. */
const SEED_TIMESTAMP = '2026-12-20T09:00:00.000Z'

export const SEED_ROLES: Role[] = [
  { id: 'role-requester', name: 'Requester' },
  { id: 'role-manager', name: 'Manager' },
  { id: 'role-finance-manager', name: 'Finance Manager' },
]

export const SEED_PERSONAS: Persona[] = [
  { id: 'persona-mert', name: 'Mert Aydın', role: 'Requester' },
  { id: 'persona-elif', name: 'Elif Şahin', role: 'Manager' },
  { id: 'persona-zeynep', name: 'Zeynep Kaya', role: 'Finance Manager' },
]

const START_NODE: StartNode = {
  id: 'n-start',
  type: 'start',
  label: 'Başlangıç',
  position: { x: 24, y: 300 },
}

const FORM_NODE: FormNode = {
  id: 'n-form',
  type: 'form',
  label: 'Satın Alma Talep Formu',
  position: { x: 180, y: 262 },
  config: {
    fields: [
      { key: 'product', label: 'Ürün', type: 'text', required: true },
      { key: 'quantity', label: 'Adet', type: 'number', required: true },
      { key: 'unitPrice', label: 'Birim Fiyat', type: 'number', required: true },
      {
        key: 'total',
        label: 'Toplam',
        type: 'number',
        required: true,
        computed: { op: 'multiply', operands: ['quantity', 'unitPrice'] },
      },
      { key: 'description', label: 'Açıklama', type: 'textarea', required: false },
    ],
  },
}

const CONDITION_NODE: ConditionNode = {
  id: 'n-condition',
  type: 'condition',
  label: 'Tutar Kontrolü',
  position: { x: 420, y: 262 },
  config: {
    rule: { field: 'total', operator: 'gte', value: 10000 },
  },
}

const MANAGER_APPROVAL_HIGH: ApprovalNode = {
  id: 'n-approval-manager',
  type: 'approval',
  label: 'Yönetici Onayı',
  position: { x: 690, y: 105 },
  config: { role: 'Manager' },
}

const FINANCE_APPROVAL: ApprovalNode = {
  id: 'n-approval-finance',
  type: 'approval',
  label: 'Finans Onayı',
  position: { x: 690, y: 225 },
  config: { role: 'Finance Manager' },
}

const MANAGER_APPROVAL_LOW: ApprovalNode = {
  id: 'n-approval-manager-low',
  type: 'approval',
  label: 'Yönetici Onayı',
  position: { x: 690, y: 400 },
  config: { role: 'Manager' },
}

const END_NODE: EndNode = {
  id: 'n-end',
  type: 'end',
  label: 'Bitiş',
  position: { x: 940, y: 338 },
}

export const SEED_NODES: WorkflowNode[] = [
  START_NODE,
  FORM_NODE,
  CONDITION_NODE,
  MANAGER_APPROVAL_HIGH,
  FINANCE_APPROVAL,
  MANAGER_APPROVAL_LOW,
  END_NODE,
]

export const SEED_EDGES: Edge[] = [
  { id: 'e-start-form', sourceNodeId: 'n-start', targetNodeId: 'n-form' },
  { id: 'e-form-condition', sourceNodeId: 'n-form', targetNodeId: 'n-condition' },
  {
    id: 'e-condition-manager-high',
    sourceNodeId: 'n-condition',
    targetNodeId: 'n-approval-manager',
    label: 'match',
  },
  {
    id: 'e-condition-manager-low',
    sourceNodeId: 'n-condition',
    targetNodeId: 'n-approval-manager-low',
    label: 'otherwise',
  },
  {
    id: 'e-manager-high-finance',
    sourceNodeId: 'n-approval-manager',
    targetNodeId: 'n-approval-finance',
  },
  {
    id: 'e-finance-end',
    sourceNodeId: 'n-approval-finance',
    targetNodeId: 'n-end',
  },
  {
    id: 'e-manager-low-end',
    sourceNodeId: 'n-approval-manager-low',
    targetNodeId: 'n-end',
  },
]

/**
 * Initial domain state: three personas/roles and the seeded Purchase Approval
 * workflow (Start → Form → Condition → Approval → Approval → End; the
 * Condition routes on `total >= 10000`).
 */
export function seedAppState(): AppState {
  return {
    workflows: [
      {
        id: 'wf-purchase-approval',
        name: 'Satın Alma Onay Akışı',
        description:
          'Satın alma taleplerini tutar eşiğine göre yöneten onay akışı.',
        nodes: SEED_NODES,
        edges: SEED_EDGES,
        createdAt: SEED_TIMESTAMP,
      },
    ],
    requests: [],
    executions: [],
    personas: SEED_PERSONAS,
    roles: SEED_ROLES,
    historyEvents: [],
  }
}
