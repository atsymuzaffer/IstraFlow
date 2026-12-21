import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from '@xyflow/react'
import type { IstraFlowEdge } from './flowTypes'

/** Default workflow edge: quiet bezier path, directional arrow, semantic branch pill. */
export function IstraEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
}: EdgeProps<IstraFlowEdge>) {
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  })

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={20}
        style={{
          stroke: selected ? 'var(--accent)' : 'var(--fg-4)',
          strokeWidth: selected ? 2 : 1.75,
        }}
      />
      {data?.branchLabel && (
        <EdgeLabelRenderer>
          <div
            className="workflow-edge-label"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <span className="workflow-edge-label-dot" aria-hidden="true" />
            {data.branchLabel}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
