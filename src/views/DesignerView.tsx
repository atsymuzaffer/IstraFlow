import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes,
  type OnConnect,
  type OnConnectEnd,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react'
import { ConnectionEditor, type ConnectionSelection } from '../components/designer/ConnectionEditor'
import { Link2, Workflow as WorkflowIcon } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Toast } from '../components/ui/Toast'
import { ViewHeader } from '../components/shell/ViewHeader'
import { CanvasControls } from '../components/designer/CanvasControls'
import { FIT_VIEW_OPTIONS } from '../components/designer/fitViewOptions'
import { IstraEdge } from '../components/designer/IstraEdge'
import { IstraNode } from '../components/designer/IstraNode'
import { NodeConfigPanel } from '../components/designer/NodeConfigPanel'
import { freePosition } from '../domain/placement'
import { NodePalette } from '../components/designer/NodePalette'
import { ValidationPanel } from '../components/designer/ValidationPanel'
import {
  branchKeyForSourceHandle,
  sourceHandleFor,
  withEdgeMarkerColor,
  workflowToFlowEdges,
  workflowToFlowNodes,
} from '../components/designer/flowMapping'
import type { IstraFlowEdge, IstraFlowNode } from '../components/designer/flowTypes'
import { WorkflowToolbar } from '../components/designer/WorkflowToolbar'
import { actions, team, workflowService } from '../domain/client'
import type { NodeType, Role, Workflow } from '../domain/types'
import { errorMessage } from '../lib/errors'
import { nodeTypeShortLabel } from '../lib/workflowNodes'
import { useDomainState, usePersistenceDegraded } from '../state/useDomainState'
import { useUiStore } from '../state/uiStore'

const nodeTypes: NodeTypes = {
  start: IstraNode,
  form: IstraNode,
  condition: IstraNode,
  automation: IstraNode, timer: IstraNode, notify: IstraNode,
  sql: IstraNode, approval: IstraNode,
  end: IstraNode,
}

const edgeTypes: EdgeTypes = {
  istra: IstraEdge,
}

const MINIMAP_NODE_COLORS: Record<NodeType, { fill: string; stroke: string }> = {
  start: {
    fill: 'color-mix(in srgb, var(--node-start) 34%, var(--surface))',
    stroke: 'var(--node-start)',
  },
  form: {
    fill: 'color-mix(in srgb, var(--node-form) 34%, var(--surface))',
    stroke: 'var(--node-form)',
  },
  condition: {
    fill: 'color-mix(in srgb, var(--node-condition) 34%, var(--surface))',
    stroke: 'var(--node-condition)',
  },
  automation: { fill:'var(--surface)', stroke:'var(--node-approval)' },
  timer: { fill:'var(--surface)', stroke:'var(--node-condition)' },
  notify: { fill:'var(--surface)', stroke:'var(--node-form)' },
  sql: { fill:'var(--surface)', stroke:'var(--node-form)' },
  approval: {
    fill: 'color-mix(in srgb, var(--node-approval) 34%, var(--surface))',
    stroke: 'var(--node-approval)',
  },
  end: {
    fill: 'color-mix(in srgb, var(--node-end) 34%, var(--surface))',
    stroke: 'var(--node-end)',
  },
}

type ToastState = { kind: 'success' | 'error'; message: string } | null

function DesignerCanvas({ workflow, roles }: { workflow: Workflow; roles: Role[] }) {
  const editable = !team || workflow.lifecycle === 'draft'
  const canvasRef = useRef<HTMLDivElement>(null)
  const [connectionEditor, connect] = useState<ConnectionSelection>()
  const [toast, setToast] = useState<ToastState>(null)
  const validationIssues = useMemo(
    () => workflowService.validateWorkflow(workflow),
    [workflow],
  )
  const validationSeverityByNode = useMemo(() => {
    const severityByNode = new Map<string, 'error' | 'warning'>()
    for (const issue of validationIssues) {
      if (!issue.nodeId) continue
      if (issue.severity === 'error' || severityByNode.get(issue.nodeId) !== 'error') {
        severityByNode.set(issue.nodeId, issue.severity)
      }
    }
    return severityByNode
  }, [validationIssues])
  const [nodes, setNodes, applyNodeChanges] = useNodesState<IstraFlowNode>(
    workflowToFlowNodes(workflow, [], validationSeverityByNode),
  )
  const [edges, setEdges] = useEdgesState<IstraFlowEdge>(workflowToFlowEdges(workflow))
  const { screenToFlowPosition, setCenter } = useReactFlow()
  const selectedDesignerNodeId = useUiStore((state) => state.selectedDesignerNodeId)
  const setSelectedDesignerNodeId = useUiStore((state) => state.setSelectedDesignerNodeId)

  const syncCanvasToWorkflow = useCallback(() => {
    setNodes((current) => workflowToFlowNodes(workflow, current, validationSeverityByNode))
    setEdges((current) => workflowToFlowEdges(workflow, current))
  }, [workflow, validationSeverityByNode, setNodes, setEdges])

  useEffect(() => {
    syncCanvasToWorkflow()
  }, [syncCanvasToWorkflow])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    const reactFlowSelectedNodeId = nodes.find((node) => node.selected)?.id ?? null
    if (reactFlowSelectedNodeId !== selectedDesignerNodeId) {
      setSelectedDesignerNodeId(reactFlowSelectedNodeId)
    }
  }, [nodes, selectedDesignerNodeId, setSelectedDesignerNodeId])

  const runGraphMutation = useCallback(
    async (mutate: () => unknown) => {
      try {
        await mutate()
      } catch (error) {
        syncCanvasToWorkflow()
        setToast({ kind: 'error', message: errorMessage(error, 'İşlem tamamlanamadı.') })
      }
    },
    [syncCanvasToWorkflow],
  )

  const handleNodesChange: OnNodesChange<IstraFlowNode> = useCallback(
    (changes) => {
      applyNodeChanges(changes)

      for (const change of changes.getByType('position')) {
        if (!change.dragging && change.position) {
          const position = { x: change.position.x, y: change.position.y }
          runGraphMutation(() =>
            actions.moveWorkflowNode({
              workflowId: workflow.id,
              nodeId: change.id,
              position,
            }),
          )
        }
      }

      for (const change of changes.getByType('remove')) {
        runGraphMutation(() =>
          actions.removeWorkflowNode({
            workflowId: workflow.id,
            nodeId: change.id,
          }),
        )
      }
    },
    [applyNodeChanges, runGraphMutation, workflow.id],
  )

  const handleEdgesChange: OnEdgesChange<IstraFlowEdge> = useCallback(
    (changes) => {
      setEdges((current) => changes.applyTo(current).map(withEdgeMarkerColor))

      for (const change of changes.getByType('remove')) {
        runGraphMutation(() =>
          actions.removeWorkflowEdge({
            workflowId: workflow.id,
            edgeId: change.id,
          }),
        )
      }
    },
    [runGraphMutation, setEdges, workflow.id],
  )

  const handleConnect: OnConnect = useCallback(
    (connection) => {
      if (!editable || !connection.source || !connection.target) return
      const source = workflow.nodes.find(n => n.id === connection.source)
      if (team && source && (source.type !== 'automation' || source.config.kind === 'set')) {
        const output = workflow.edges.find(e => e.sourceNodeId === source.id &&
          sourceHandleFor(source, e.label) === connection.sourceHandle)
        if (output && output.targetNodeId !== connection.target && source.id !== connection.target) {
          connect({ source: source.id, edgeId: output.id, target: connection.target })
          return
        }
      }
      runGraphMutation(() =>
        actions.addWorkflowEdge({
          workflowId: workflow.id,
          sourceNodeId: connection.source,
          targetNodeId: connection.target,
          label: branchKeyForSourceHandle(connection.sourceHandle),
        }),
      )
    },
    [editable, runGraphMutation, workflow],
  )

  // React Flow handles port drops itself. On a missed port, accept the
  // destination card as its single input, including on touch screens.
  const handleCardDrop: OnConnectEnd = (event, state) => {
    if (!editable || state.isValid || state.fromHandle?.type !== 'source' || !state.fromNode) return
    const point = 'changedTouches' in event ? event.changedTouches[0] : event
    if (!point) return
    const hit = document.elementFromPoint(point.clientX, point.clientY)
    if (!hit || hit.closest('.react-flow__handle')) return
    const card = hit.closest<HTMLElement>('.react-flow__node')
    if (!card || !canvasRef.current?.contains(card)) return
    const target = workflow.nodes.find((node) => node.id === card.dataset.id)
    if (!target || target.type === 'start' || target.id === state.fromNode.id) return
    handleConnect({
      source: state.fromNode.id,
      sourceHandle: state.fromHandle.id ?? null,
      target: target.id,
      targetHandle: 'target',
    })
  }

  const handleAddNode = useCallback(
    async (type: NodeType, edgeId?: string) => {
      const rect = canvasRef.current?.getBoundingClientRect()
      const screenPoint = rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      const center = screenToFlowPosition(screenPoint)
      const width = type === 'start' || type === 'end' ? 120 : 216
      const height = type === 'start' || type === 'end' ? 32 : 76

      try {
        const node = await actions.addWorkflowNode({
          workflowId: workflow.id,
          type,
          edgeId,
          position: freePosition(workflow.nodes,{
            x: center.x - width / 2,
            y: center.y - height / 2,
          }),
        })
        const committedWorkflow = workflowService
          .getState()
          .workflows.find((candidate) => candidate.id === workflow.id)
        if (committedWorkflow) {
          if (edgeId) {
            setEdges(workflowToFlowEdges(committedWorkflow))
            const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
            void setCenter(node.position.x+216,node.position.y+40,{zoom:0.88,duration:reduced?0:200})
          }
          setNodes((current) =>
            workflowToFlowNodes(committedWorkflow, current, validationSeverityByNode).map((candidate) => ({
              ...candidate,
              selected: candidate.id === node.id,
            })),
          )
        }
        setToast({
          kind: 'success',
          message: `${nodeTypeShortLabel({ type })} düğümü eklendi.`,
        })
      } catch (error) {
        setToast({ kind: 'error', message: errorMessage(error, 'İşlem tamamlanamadı.') })
      }
    },
    [screenToFlowPosition, workflow, setNodes, setEdges, setCenter, validationSeverityByNode],
  )

  const closeInspector = useCallback(() => {
    setNodes((current) =>
      current.map((node) => (node.selected ? { ...node, selected: false } : node)),
    )
    setEdges((current) =>
      current.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
    )
    setSelectedDesignerNodeId(null)
  }, [setEdges, setNodes, setSelectedDesignerNodeId])

  const selectNode = useCallback(
    (nodeId: string) => {
      setNodes((current) =>
        current.map((node) => ({ ...node, selected: node.id === nodeId })),
      )
      setEdges((current) =>
        current.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
      )
      setSelectedDesignerNodeId(nodeId)
      const target = nodes.find((node) => node.id === nodeId)
      if (target) {
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
        setCenter(target.position.x + 108, target.position.y + 43, {
          zoom: 1,
          duration: reducedMotion ? 0 : 200,
        })
      }
    },
    [nodes, setCenter, setEdges, setNodes, setSelectedDesignerNodeId],
  )

  const selectedNode = nodes.find((node) => node.id === selectedDesignerNodeId)?.data.workflowNode
  const selectedEdge = edges.find(e => e.selected)
  const selectedBranchTopology = selectedNode?.type === 'condition'
    ? workflow.edges
        .filter((edge) => edge.sourceNodeId === selectedNode.id)
        .map((edge) => edge.id)
        .join('|')
    : ''

  return (
    <div ref={canvasRef} className="workflow-designer-canvas relative min-h-0 flex-1 overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        onConnectEnd={handleCardDrop}
        connectionRadius={36}
        connectOnClick
        onPaneClick={closeInspector}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        minZoom={0.5}
        maxZoom={1.5}
        nodesDraggable={editable}
        nodesConnectable={editable}
        nodesFocusable
        edgesFocusable
        elementsSelectable={editable}
        deleteKeyCode={editable && !connectionEditor ? ['Backspace', 'Delete'] : null}
        connectionLineStyle={{ stroke: 'var(--accent)', strokeWidth: 1.75 }}
        className="workflow-react-flow"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1}
          color="color-mix(in srgb, var(--border) 55%, transparent)"
          bgColor="transparent"
        />
        <CanvasControls />
        <MiniMap
          className="workflow-minimap"
          width={160}
          height={104}
          pannable
          zoomable
          ariaLabel="Akış mini haritası"
          bgColor="var(--surface)"
          maskColor="color-mix(in srgb, var(--bg) 74%, transparent)"
          maskStrokeColor="var(--accent)"
          maskStrokeWidth={1}
          nodeBorderRadius={4}
          nodeStrokeWidth={1.5}
          nodeColor={(node) => {
            if (node.data?.validationSeverity === 'error') return 'var(--rejected)'
            if (node.data?.validationSeverity === 'warning') return 'var(--pending)'
            return MINIMAP_NODE_COLORS[node.type as NodeType]?.fill ?? 'var(--surface)'
          }}
          nodeStrokeColor={(node) => {
            if (node.data?.validationSeverity === 'error') return 'var(--rejected)'
            if (node.data?.validationSeverity === 'warning') return 'var(--pending)'
            return MINIMAP_NODE_COLORS[node.type as NodeType]?.stroke ?? 'var(--border)'
          }}
          style={{ bottom: 'var(--workflow-minimap-bottom, 20px)' }}
        />
      </ReactFlow>
      {editable && workflow.nodes.length === 0 && (
        <div
          role="region"
          aria-label="Boş tuval"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
        >
          <div className="pointer-events-auto">
            <EmptyState
              icon={WorkflowIcon}
              action={
                <Button variant="primary" onClick={() => handleAddNode('start')}>
                  Başlangıç düğümü ekle
                </Button>
              }
            >
              Tuval boş; ilk düğümü ekleyerek akışı yeniden kurun.
            </EmptyState>
          </div>
        </div>
      )}
      {editable && <NodePalette onAddNode={handleAddNode} workflow={workflow} selectedEdge={selectedEdge?.id}/>}
      {editable && workflow.nodes.length > 1 && (
        <Button className="absolute top-3 left-20 z-20 shadow-ctrl max-[1023px]:top-auto max-[1023px]:left-3 max-[1023px]:bottom-[calc(var(--workflow-minimap-bottom)+44px)] max-[359px]:px-2"
          aria-haspopup="dialog"
          onClick={() => connect({source: selectedEdge?.source ?? selectedNode?.id, edgeId: selectedEdge?.id})}>
          <Link2 size={14} />Düğümleri bağla
        </Button>
      )}
      {editable && connectionEditor && (
        <ConnectionEditor workflow={workflow} initial={connectionEditor} close={message => {
          connect(undefined)
          if (message) setToast({kind:'success', message})
        }} />
      )}
      <ValidationPanel issues={validationIssues} workflow={workflow} onSelectNode={selectNode} />
      {editable && selectedNode && (
        <NodeConfigPanel
          key={`${selectedNode.id}:${selectedBranchTopology}`}
          node={selectedNode}
          workflow={workflow}
          roles={roles}
          onClose={closeInspector}
          onSaved={(message) => setToast({ kind: 'success', message })}
        />
      )}
      {toast && <Toast kind={toast.kind} message={toast.message} />}
    </div>
  )
}

/** Visual workflow designer: React Flow canvas over the framework-free graph service. */
export function DesignerView() {
  const { workflows, roles } = useDomainState()
  const persistenceDegraded = usePersistenceDegraded()
  const [selected, select] = useState('')
  const [canvasVersion, reset] = useState(0)
  const workflow = workflows.find(w => w.id === selected) ?? workflows[0]

  if (!workflow) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <ViewHeader title="Akış Tasarımı" />
        <div className="relative flex-1 overflow-hidden">
          <div className="bg-dotgrid absolute inset-0" />
          <div className="absolute inset-0 flex items-center justify-center">
            <EmptyState icon={WorkflowIcon}>
              Henüz düzenlenebilir bir akış bulunmuyor.
            </EmptyState>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {team ? (
        <WorkflowToolbar key={`toolbar-${workflow.id}`} workflow={workflow} workflows={workflows} select={select} reset={()=>reset(v=>v+1)} />
      ) : <ViewHeader
        title={workflow.name}
        meta={
          <span className="flex items-center gap-3 text-xs text-(--fg-2)">
            <span>{workflow.nodes.length} düğüm</span>
            <span>{workflow.edges.length} bağlantı</span>
            <span>{persistenceDegraded ? 'Depolamaya yazılamıyor' : 'Otomatik kaydediliyor'}</span>
          </span>
        }
      />}
      <ReactFlowProvider key={workflow.id+":"+canvasVersion}>
        <DesignerCanvas key={workflow.id} workflow={workflow} roles={roles} />
      </ReactFlowProvider>
    </div>
  )
}
