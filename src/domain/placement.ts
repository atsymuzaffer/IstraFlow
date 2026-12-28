import type { Position, Workflow, WorkflowNode } from './types.ts'

// Keep a gap around the largest card. Prefer the nearest free row in the
// visible area when the designer adds multiple independent steps.
export function freePosition(nodes: WorkflowNode[], anchor: Position): Position {
  for (let i = 0; i <= nodes.length; i++) {
    const y = anchor.y + Math.ceil(i / 2) * (i % 2 ? 128 : -128)
    if (!nodes.some((n) => Math.abs(n.position.x - anchor.x) < 256 && Math.abs(n.position.y - y) < 124)) {
      return { x: anchor.x, y }
    }
  }
  return { x: anchor.x, y: Math.max(...nodes.map((n) => n.position.y)) + 128 }
}

// Split an existing edge without changing its id, source handle or label.
// Downstream nodes move together to leave a gap on left-to-right layouts.
export function insertStep(
  workflow: Workflow,
  edgeId: string,
  node: WorkflowNode,
  nextId: string,
): Workflow {
  const edge = workflow.edges.find((e) => e.id === edgeId)
  const source = workflow.nodes.find((n) => n.id === edge?.sourceNodeId)
  const target = workflow.nodes.find((n) => n.id === edge?.targetNodeId)
  if (!edge || !target || !source) throw new Error('Seçilen bağlantı bulunamadı.')
  if (!['approval', 'sql', 'timer', 'notify','automation'].includes(node.type))
    throw new Error('Bu düğüm araya eklenemez.')
  const x = target.position.x
  const y = target.position.y - (target.type === 'end' ? 22 : 0)
  const forward = x > source.position.x
  const nodes = workflow.nodes.map((n) =>
    forward && n.position.x >= x ? { ...n, position: { ...n.position, x: n.position.x + 296 } } : n,
  )
  node.position = freePosition(nodes, { x: forward ? x : x - 296, y })
  return {
    ...workflow,
    nodes: [...nodes, node],
    edges: [
      ...workflow.edges.map((e) => (e.id === edgeId ? { ...e, targetNodeId: node.id } : e)),
      { id: nextId, sourceNodeId: node.id, targetNodeId: target.id },
    ],
  }
}
