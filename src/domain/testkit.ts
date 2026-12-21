import type { StorageLike } from './service'
import type {
  AppState,
  ConditionNode,
  Edge,
  FormNode,
  StartNode,
  EndNode,
  ApprovalNode,
  Workflow,
  WorkflowNode,
} from './types'
import { seedAppState } from './seed'

/** In-memory StorageLike for tests. */
export function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

export function baseState(): AppState {
  return seedAppState()
}

export function seededWorkflow(state: AppState = baseState()): Workflow {
  const workflow = state.workflows[0]
  if (!workflow) throw new Error('seed state has no workflow')
  return workflow
}

export function requesterPersona(state: AppState = baseState()) {
  const persona = state.personas.find((p) => p.role === 'Requester')
  if (!persona) throw new Error('seed state has no Requester persona')
  return persona
}

export function personaByRole(role: string, state: AppState = baseState()) {
  const persona = state.personas.find((p) => p.role === role)
  if (!persona) throw new Error(`seed state has no ${role} persona`)
  return persona
}

const START: StartNode = {
  id: 't-start',
  type: 'start',
  position: { x: 0, y: 0 },
}

const END: EndNode = {
  id: 't-end',
  type: 'end',
  position: { x: 300, y: 0 },
}

export function makeFormNode(id = 't-form'): FormNode {
  return {
    id,
    type: 'form',
    position: { x: 100, y: 0 },
    config: {
      fields: [
        { key: 'product', label: 'Ürün', type: 'text', required: true },
        { key: 'total', label: 'Toplam', type: 'number', required: true },
      ],
    },
  }
}

export function makeConditionNode(
  id = 't-condition',
  rule: ConditionNode['config']['rule'] = {
    field: 'total',
    operator: 'gte',
    value: 100,
  },
): ConditionNode {
  return {
    id,
    type: 'condition',
    position: { x: 200, y: 0 },
    config: { rule },
  }
}

export function makeApprovalNode(
  id: string,
  role = 'Manager',
): ApprovalNode {
  return {
    id,
    type: 'approval',
    position: { x: 200, y: 100 },
    config: { role },
  }
}

export function edge(
  id: string,
  sourceNodeId: string,
  targetNodeId: string,
  label?: string,
): Edge {
  return { id, sourceNodeId, targetNodeId, label }
}

/**
 * Minimal valid workflow factory: start → form → condition → approval → end,
 * with the condition branching on `match`/`otherwise` labels.
 */
export function makeWorkflow(overrides: {
  nodes?: WorkflowNode[]
  edges?: Edge[]
  id?: string
} = {}): Workflow {
  const nodes = overrides.nodes ?? [
    START,
    makeFormNode(),
    makeConditionNode(),
    makeApprovalNode('t-approval'),
    END,
  ]
  const edges = overrides.edges ?? [
    edge('e1', 't-start', 't-form'),
    edge('e2', 't-form', 't-condition'),
    edge('e3', 't-condition', 't-approval', 'match'),
    edge('e4', 't-condition', 't-end', 'otherwise'),
    edge('e5', 't-approval', 't-end'),
  ]
  return {
    id: overrides.id ?? 'wf-test',
    name: 'Test Akışı',
    nodes,
    edges,
    createdAt: '2026-12-21T00:00:00.000Z',
  }
}
