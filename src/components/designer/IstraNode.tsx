import { memo, useRef, type MouseEvent, type PointerEvent } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { AlertTriangle, CircleX, type LucideIcon } from 'lucide-react'
import { CONDITION_BRANCH_KEYS } from '../../domain/branches'
import { nodeDisplayLabel, nodeTypeShortLabel } from '../../lib/workflowNodes'
import { CONDITION_SOURCE_HANDLES } from './flowMapping'
import type { IstraFlowNode } from './flowTypes'
import { NODE_TYPE_ICONS } from './nodeVisuals'

function TargetHandle() {
  return (
    <Handle
      id="target"
      type="target"
      title="Giriş noktası"
      position={Position.Left}
      className="workflow-handle"
    />
  )
}

function SourceHandle({ id = 'source', top }: { id?: string; top?: string }) {
  return (
    <Handle
      id={id}
      type="source"
      title={id === 'source' ? 'Çıkış noktasını hedef düğüme sürükleyin' : id === 'source-match' ? 'Koşul sağlanırsa' : 'Koşul sağlanmazsa'}
      position={Position.Right}
      className="workflow-handle"
      style={top ? { top } : undefined}
    />
  )
}

function NodeHeader({
  icon: Icon,
  label,
  validationSeverity,
}: {
  icon: LucideIcon
  label: string
  validationSeverity?: 'error' | 'warning'
}) {
  const ValidationIcon = validationSeverity === 'error' ? CircleX : AlertTriangle
  return (
    <div className="workflow-node-header">
      <span className="workflow-node-chip" aria-hidden="true">
        <Icon size={12} strokeWidth={2.2} />
      </span>
      <span className="workflow-node-type">{label}</span>
      {validationSeverity && (
        <ValidationIcon size={12} strokeWidth={2.2} className="workflow-node-invalid-icon" aria-hidden="true" />
      )}
    </div>
  )
}

function IstraNodeComponent({ data, selected }: NodeProps<IstraFlowNode>) {
  // Dropping on the source card itself can generate a click on the card
  // instead of its port. Do not let that click open the full-screen inspector.
  const fromPort = useRef(false)
  const portEvents = {
    onPointerDownCapture(event: PointerEvent<HTMLDivElement>) {
      fromPort.current = event.target instanceof Element && !!event.target.closest('.react-flow__handle')
    },
    onClick(event: MouseEvent<HTMLDivElement>) {
      if ((event.detail && fromPort.current) ||
        (event.target instanceof Element && event.target.closest('.react-flow__handle'))) {
        event.stopPropagation()
      }
      fromPort.current = false
    },
  }
  const node = data.workflowNode
  const Icon = NODE_TYPE_ICONS[node.type]
  const title = nodeDisplayLabel(node)
  const selectedClass = selected ? 'is-selected' : ''
  const validationClass =
    data.validationSeverity === 'error'
      ? 'is-invalid'
      : data.validationSeverity === 'warning'
        ? 'is-warning'
        : ''
  const stateClasses = `${selectedClass} ${validationClass}`
  const hasValidationIssue = Boolean(data.validationSeverity)
  const ValidationIcon = data.validationSeverity === 'error' ? CircleX : AlertTriangle

  if (node.type === 'start' || node.type === 'end') {
    return (
      <div
        {...portEvents}
        className={`workflow-node-pill workflow-node-accent-${node.type} ${stateClasses}`}
        title={title}
      >
        <span className="workflow-node-pill-chip" aria-hidden="true">
          <Icon size={9} strokeWidth={2.4} />
        </span>
        <span className="workflow-node-pill-title">{title}</span>
        {hasValidationIssue && (
          <ValidationIcon size={12} strokeWidth={2.2} className="workflow-node-invalid-icon" aria-hidden="true" />
        )}
        {node.type === 'start' ? <SourceHandle /> : <TargetHandle />}
      </div>
    )
  }

  const body = (
    <>
      <NodeHeader
        icon={Icon}
        label={nodeTypeShortLabel(node)}
        validationSeverity={data.validationSeverity}
      />
      <div className="workflow-node-title">{title}</div>
      <div className="workflow-node-summary">{data.summary}</div>
    </>
  )

  if (node.type === 'condition') {
    return (
      <div
        {...portEvents}
        className={`workflow-node-condition workflow-node-accent-condition ${stateClasses}`}
        title={title}
      >
        <div className="workflow-node-condition-frame" aria-hidden="true" />
        <div className="workflow-node-condition-body">{body}</div>
        <TargetHandle />
        <SourceHandle id={CONDITION_SOURCE_HANDLES[CONDITION_BRANCH_KEYS.match]} top="30%" />
        <SourceHandle
          id={CONDITION_SOURCE_HANDLES[CONDITION_BRANCH_KEYS.otherwise]}
          top="70%"
        />
      </div>
    )
  }

  return (
    <div
      {...portEvents}
      className={`workflow-node-card workflow-node-accent-${node.type} ${stateClasses}`}
      title={title}
    >
      {body}
      <TargetHandle />
      <SourceHandle />
    </div>
  )
}

export const IstraNode = memo(IstraNodeComponent)
