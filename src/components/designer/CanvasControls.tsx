import { Panel, useReactFlow, useViewport } from '@xyflow/react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { FIT_VIEW_OPTIONS } from './fitViewOptions'

/** Bottom-left canvas zoom controls with visible zoom percentage. */
export function CanvasControls() {
  const { zoom } = useViewport()
  const { zoomIn, zoomOut, fitView } = useReactFlow()

  return (
    <Panel position="bottom-left" style={{ margin: 12 }}>
      <div className="workflow-canvas-controls" role="group" aria-label="Tuval kontrolleri">
        <button
          type="button"
          aria-label="Uzaklaştır"
          onClick={() => void zoomOut()}
        >
          <Minus size={14} strokeWidth={2} aria-hidden="true" />
        </button>
        <div className="workflow-canvas-control-separator" aria-hidden="true" />
        <div className="workflow-canvas-zoom" aria-live="polite">
          %{Math.round(zoom * 100)}
        </div>
        <div className="workflow-canvas-control-separator" aria-hidden="true" />
        <button
          type="button"
          aria-label="Yakınlaştır"
          onClick={() => void zoomIn()}
        >
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
        </button>
        <div className="workflow-canvas-control-separator" aria-hidden="true" />
        <button
          type="button"
          aria-label="Görünümü sığdır"
          onClick={() => void fitView(FIT_VIEW_OPTIONS)}
        >
          <Maximize2 size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </Panel>
  )
}
