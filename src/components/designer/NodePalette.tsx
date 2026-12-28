import { SubprocessPicker } from './SubprocessPicker'
import { useState } from 'react'
import { BetweenHorizontalStart, X } from 'lucide-react'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import { team } from '../../domain/client'
import { permitted } from '../../domain/access'
import { useSelectedPersona } from '../../state/useSelectedPersona'
import type { NodeType, Workflow } from '../../domain/types'
import { nodeTypeShortLabel } from '../../lib/workflowNodes'
import { NODE_TYPE_ICONS } from './nodeVisuals'

const NODE_TYPES: NodeType[] = ['start', 'form', 'condition', 'approval', 'end']

interface NodePaletteProps {
  onAddNode: (type: NodeType, edgeId?: string) => void
  workflow: Workflow
  selectedEdge?: string
}

/** Floating 48px node palette rail (DESIGN.md §10). */
export function NodePalette({ onAddNode, workflow, selectedEdge }: NodePaletteProps) {
  const [edge, choose] = useState('')
  const labelOf = (id: string) => workflow.nodes.find((n) => n.id === id)?.label || id
  const { persona } = useSelectedPersona()
  const types: NodeType[] = team ? [...NODE_TYPES, 'automation', 'timer', 'notify'] : NODE_TYPES
  if (team && permitted(persona, 'write') && permitted(persona, 'sources')) types.push('sql')
  return (
    <div className="workflow-node-rail" role="group" aria-label="Düğüm paleti">
      {team && workflow.edges.length > 0 && (
        <>
          <button
            type="button"
            aria-label="Araya adım ekle"
            aria-expanded={!!edge}
            className="workflow-palette-button text-(--accent)"
            onClick={() => choose(edge ? '' : selectedEdge || workflow.edges[0].id)}
          >
            <BetweenHorizontalStart size={16} />
            {!edge && <span className="workflow-palette-tooltip" role="tooltip">Araya adım ekle</span>}
          </button>
          {edge && (
            <section
              aria-label="Araya adım ekle"
              className="absolute left-14 top-0 max-[1023px]:top-auto max-[1023px]:bottom-full max-[1023px]:left-1/2 max-[1023px]:-translate-x-1/2 max-[1023px]:max-w-[90vw] max-h-[calc(100dvh-13rem)] w-80 space-y-3 overflow-auto rounded-lg border border-(--border) bg-(--bg-sidebar) p-4 shadow-float"
              onKeyDown={(e) => {
                if (e.key === 'Escape') choose('')
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Araya adım ekle</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Bağlantı seçimini kapat"
                  onClick={() => choose('')}
                >
                  <X size={14} />
                </Button>
              </div>
              <label className="grid gap-1 text-xs text-(--fg-2)">
                Bağlantı seçin
                <select value={edge} className={inputClass()} onChange={(e) => choose(e.target.value)}>
                  {workflow.edges.map((e) => (
                    <option key={e.id} value={e.id}>
                      {labelOf(e.sourceNodeId)}
                      {e.label ? ' (' + e.label + ')' : ''} → {labelOf(e.targetNodeId)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {types
                  .filter((type) => ['approval', 'timer', 'notify', 'sql','automation'].includes(type))
                  .map((type) => {
                    const Icon = NODE_TYPE_ICONS[type]
                    return (
                      <Button
                        key={type}
                        onClick={() => {
                          onAddNode(type, edge)
                          choose('')
                        }}
                      >
                        <Icon size={14} />
                        {nodeTypeShortLabel({ type })}
                      </Button>
                    )
                  })}
              </div>
              <p className="text-xs text-(--fg-2)">Yeni adım iki düğüme de bağlanır. Koşul dalı korunur.</p>
              <SubprocessPicker workflow={workflow} edge={edge} close={() => choose('')} />
            </section>
          )}
        </>
      )}
      {types.map((type) => {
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
