import type { NodeType } from '../../domain/types'
import { nodeTypeShortLabel } from '../../lib/workflowNodes'
import { NODE_TYPE_ICONS } from './nodeVisuals'

const NODE_TYPES: NodeType[] = ['start', 'form', 'condition', 'approval', 'end']

interface NodePaletteProps {
  onAddNode: (type: NodeType) => void
}

/** Floating 48px node palette rail (DESIGN.md §10). */
export function NodePalette({ onAddNode }: NodePaletteProps) {
  return (
    <div className="workflow-node-rail" role="group" aria-label="Düğüm paleti">
      {NODE_TYPES.map((type) => {
        const Icon = NODE_TYPE_ICONS[type]
        const label = nodeTypeShortLabel({ type })
        return (
          <button
            key={type}
            type="button"
            className={`workflow-palette-button workflow-node-accent-${type}`}
            aria-label={`${label} düğümü ekle`}
            onClick={() => onAddNode(type)}
          >
            <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
            <span className="workflow-palette-dot" aria-hidden="true" />
            <span className="workflow-palette-tooltip" role="tooltip">
              {label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
