import { MarkerType } from '@xyflow/react'
import { CONDITION_BRANCH_KEYS, type ConditionBranchKey } from '../../domain/branches'
import type { Workflow, WorkflowNode } from '../../domain/types'
import { conditionBranchLabel, nodeConfigSummary } from '../../lib/workflowNodes'
import type { IstraFlowEdge, IstraFlowNode } from './flowTypes'

export const CONDITION_SOURCE_HANDLES: Record<ConditionBranchKey, string> = {
  [CONDITION_BRANCH_KEYS.match]: 'source-match',
  [CONDITION_BRANCH_KEYS.otherwise]: 'source-otherwise',
}

export function branchKeyForSourceHandle(sourceHandle?: string | null): string | undefined {
  if (sourceHandle === CONDITION_SOURCE_HANDLES[CONDITION_BRANCH_KEYS.match]) {
    return CONDITION_BRANCH_KEYS.match
  }
  if (sourceHandle === CONDITION_SOURCE_HANDLES[CONDITION_BRANCH_KEYS.otherwise]) {
    return CONDITION_BRANCH_KEYS.otherwise
  }
  return undefined
}

export function sourceHandleFor(node: WorkflowNode, edgeLabel?: string): string {
  if (node.type !== 'condition') return 'source'
  return edgeLabel?.trim().toLowerCase() === CONDITION_BRANCH_KEYS.otherwise
    ? CONDITION_SOURCE_HANDLES[CONDITION_BRANCH_KEYS.otherwise]
    : CONDITION_SOURCE_HANDLES[CONDITION_BRANCH_KEYS.match]
}

export function workflowToFlowNodes(
  workflow: Workflow,
  previous: IstraFlowNode[] = [],
  validationSeverityByNode: ReadonlyMap<string, 'error' | 'warning'> = new Map(),
): IstraFlowNode[] {
  return workflow.nodes.map((workflowNode) => {
    const existing = previous.find((node) => node.id === workflowNode.id)
    return {
      ...existing,
      id: workflowNode.id,
      type: workflowNode.type,
      position: existing?.dragging ? existing.position : { ...workflowNode.position },
      data: {
        workflowNode,
        summary: nodeConfigSummary(workflowNode, workflow),
        validationSeverity: validationSeverityByNode.get(workflowNode.id),
      },
      ariaLabel: workflowNode.label,
      selected: existing?.selected ?? false,
      dragging: existing?.dragging ?? false,
    }
  })
}

function arrowMarker(selected: boolean) {
  return {
    type: MarkerType.ArrowClosed,
    width: 16,
    height: 16,
    color: selected ? 'var(--accent)' : 'var(--fg-4)',
  }
}

export function withEdgeMarkerColor(edge: IstraFlowEdge): IstraFlowEdge {
  return {
    ...edge,
    markerEnd: arrowMarker(edge.selected ?? false),
  }
}

export function workflowToFlowEdges(
  workflow: Workflow,
  previous: IstraFlowEdge[] = [],
): IstraFlowEdge[] {
  return workflow.edges.map((edge) => {
    const sourceNode = workflow.nodes.find((node) => node.id === edge.sourceNodeId)
    const existing = previous.find((candidate) => candidate.id === edge.id)
    const selected = existing?.selected ?? false
    return {
      ...existing,
      id: edge.id,
      type: 'istra',
      source: edge.sourceNodeId,
      target: edge.targetNodeId,
      sourceHandle: sourceNode ? sourceHandleFor(sourceNode, edge.label) : undefined,
      targetHandle: 'target',
      data: {
        branchLabel: conditionBranchLabel(edge, sourceNode),
      },
      markerEnd: arrowMarker(selected),
      selected,
    }
  })
}
