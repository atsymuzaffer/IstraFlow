import type { Workflow, WorkflowNode } from './types.ts'
import { insertStep } from './placement.ts'

type Step = Extract<WorkflowNode, { type: 'approval' | 'timer' | 'notify' }>

// A reusable segment is a pinned, linear section of a published process.
// Follow edges instead of relying on the editor's node insertion order.
export function reusableSteps(source: Workflow, target: Workflow): Step[] {
  if (
    target.lifecycle !== 'draft' ||
    (source.lifecycle && source.lifecycle !== 'active') ||
    (source.familyId ?? source.id) === (target.familyId ?? target.id)
  )
    return []
  const nodes = new Map(source.nodes.map((n) => [n.id, n]))
  function next(id: string) {
    const edges = source.edges.filter((e) => e.sourceNodeId === id)
    return edges.length === 1 ? nodes.get(edges[0].targetNodeId) : undefined
  }
  const start = source.nodes.find((n) => n.type === 'start')
  const form = start && next(start.id)
  if (form?.type !== 'form') return []
  const steps: Step[] = []
  let node = next(form.id)
  while (node && node.type !== 'end') {
    if (steps.length >= 32 || (node.type !== 'approval' && node.type !== 'timer' && node.type !== 'notify'))
      return []
    steps.push(node)
    node = next(node.id)
  }
  return node && steps.length + 3 === nodes.size ? steps : []
}

export function insertSubprocess(
  target: Workflow,
  edgeId: string,
  source: Workflow,
  generate: () => string,
) {
  const steps = reusableSteps(source, target)
  if (!steps.length)
    throw new Error('Yayımdaki farklı bir sürecin sıralı onay, bekleme ve bildirim adımlarını seçin.')
  const edge = target.edges.find((e) => e.id === edgeId)
  if (!edge || target.nodes.find((n) => n.id === edge.targetNodeId)?.type === 'form')
    throw new Error('Formdan sonraki bir bağlantıyı seçin.')
  let result = target
  let link = edgeId
  for (const step of steps) {
    const node = structuredClone(step)
    node.id = generate()
    node.label = (source.name + ' v' + (source.version ?? 1) + ' · ' + (node.label || node.type)).slice(
      0,
      200,
    )
    // Permission to edit a source field must not grant access to a namesake in the parent.
    if (node.type === 'approval') delete node.config.editable
    const next = generate()
    result = insertStep(result, link, node, next)
    link = next
  }
  return result
}
