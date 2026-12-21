import type { Edge as FlowEdge, Node as FlowNode } from '@xyflow/react'
import type { WorkflowNode } from '../../domain/types'

export interface IstraNodeData extends Record<string, unknown> {
  workflowNode: WorkflowNode
  summary: string
  validationSeverity?: 'error' | 'warning'
}

export type IstraFlowNode = FlowNode<IstraNodeData, WorkflowNode['type']>

export interface IstraEdgeData extends Record<string, unknown> {
  branchLabel?: string
}

export type IstraFlowEdge = FlowEdge<IstraEdgeData, 'istra'>
