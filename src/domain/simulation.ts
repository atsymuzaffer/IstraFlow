import {
  evaluateRules,
  MAX_NODE_TRANSITIONS,
  nodeById,
  normalizeFormData,
  outgoingEdges,
  selectConditionBranch,
  validateWorkflow,
} from './engine.ts'
import type { FormValues, Role, Workflow, WorkflowNode } from './types.ts'

export interface SimulatedStep {
  node: WorkflowNode
  evaluation?: ReturnType<typeof evaluateRules>
}

/**
 * Read-only path preview. Reuse the production rules and normalization,
 * assume every review accepts without edits, and skip external effects.
 * No workspace, service, network or database is available to this function.
 */
export function simulatePath(workflow: Workflow, roles: Role[], input: FormValues) {
  const issue = validateWorkflow(workflow, roles).find((i) => i.severity === 'error')
  if (issue) throw new Error(issue.message)
  const values = normalizeFormData(workflow, input)
  const path: SimulatedStep[] = []
  const visited = new Set<string>()
  let node = workflow.nodes.find((n) => n.type === 'start') as WorkflowNode | undefined
  while (node) {
    if (visited.has(node.id) || path.length >= MAX_NODE_TRANSITIONS) {
      throw new Error('Deneme durdu. Akışta döngü veya çok fazla adım var.')
    }
    visited.add(node.id)
    const evaluation = node.type === 'condition' ? evaluateRules(node.config, values) : undefined
    path.push({ node, evaluation })
    if (node.type === 'end') return path
    const next = evaluation
      ? selectConditionBranch(workflow.edges, node.id, evaluation.matched)
      : outgoingEdges(workflow.edges, node.id)[0]
    if (!next) throw new Error((node.label || node.id) + ' için uygun çıkış bulunamadı.')
    node = nodeById(workflow, next.targetNodeId)
  }
  throw new Error('Başlangıç veya hedef düğümü bulunamadı.')
}
