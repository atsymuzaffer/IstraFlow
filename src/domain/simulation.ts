import { convert, routeTarget, sourceValue, type Variable } from './automation.ts'
import {
  formFieldsOf,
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
  actionLabel?: string
  evaluation?: ReturnType<typeof evaluateRules>
}

/**
 * Read-only path preview. Reuse the production rules and normalization,
 * model the selected decisions without edits and skip external effects.
 * No workspace, service, network or database is available to this function.
 */
export function simulatePath(
  workflow: Workflow,
  roles: Role[],
  input: FormValues,
  decisions: Record<string, string> = {},
  outcomes: Record<string, string> = {},
) {
  const issue = validateWorkflow(workflow, roles).find((i) => i.severity === 'error')
  if (issue) throw new Error(issue.message)
  const values = normalizeFormData(workflow, input)
  const path: SimulatedStep[] = []
  const fields = formFieldsOf(workflow)
  const variables: Record<string, Variable> = {}
  const get = (key: string) => sourceValue(key, values, fields, variables)
  const visited = new Set<string>()
  let node = workflow.nodes.find((n) => n.type === 'start') as WorkflowNode | undefined
  while (node) {
    if (visited.has(node.id) || path.length >= MAX_NODE_TRANSITIONS) {
      throw new Error('Deneme durdu. Akışta döngü veya çok fazla adım var.')
    }
    visited.add(node.id)
    const evaluation = node.type === 'condition' ? evaluateRules(node.config, values) : undefined
    const step: SimulatedStep = { node, evaluation }
    path.push(step)
    if (node.type === 'end') return path
    if (node.type === 'approval' && node.config.actions?.length) {
      const code = decisions[node.id] ?? 'approve'
      const action = node.config.actions.find((a) => a.code === code)
      if (!action && code !== 'approve') throw new Error('Deneme için geçerli bir işlem seçin.')
      variables['action:' + node.id] = code
      step.actionLabel = action?.label ?? node.config.approveLabel ?? 'Onayla'
    }
    const exits = outgoingEdges(workflow.edges, node.id)
    let next = evaluation ? selectConditionBranch(workflow.edges, node.id, evaluation.matched) : exits[0]
    if (node.type === 'automation') {
      const c = node.config
      const outcome = outcomes[node.id]
      if (c.kind === 'read' || c.kind === 'http' || c.kind === 'fork') {
        if (c.kind === 'read' && !outcome) return path
        const error = outcome && outcome !== 'success'
        const excluded =
          c.kind === 'fork'
            ? Object.values(c.review ?? {})
            : c.kind === 'read'
              ? [c.empty, c.error]
              : [c.error]
        next = exits.find((e) => (error ? e.id === outcome : !excluded.includes(e.id)))
        if (error)
          step.actionLabel = 'Alternatif yol / ' + (nodeById(workflow, next?.targetNodeId ?? '')?.label ?? '')
      }
      if (c.kind === 'set') variables['var:' + node.id] = convert(get(c.source), c.dataType)
      if (c.kind === 'route') {
        const edgeId = routeTarget(c, get(c.source))
        next = exits.find((e) => e.id === edgeId)
      }
    }
    if (!next) throw new Error((node.label || node.id) + ' için uygun çıkış bulunamadı.')
    node = nodeById(workflow, next.targetNodeId)
  }
  throw new Error('Başlangıç veya hedef düğümü bulunamadı.')
}
