import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Unlink, X } from 'lucide-react'
import type { Edge, Workflow, WorkflowNode } from '../../domain/types'
import { actions } from '../../domain/client'
import {
  conditionBranchLabel,
  conditionRuleSummary,
  nodeDisplayLabel,
  nodeTypeShortLabel,
} from '../../lib/workflowNodes'
import { errorMessage } from '../../lib/errors'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import { sourceHandleFor } from './flowMapping'

export interface ConnectionSelection {
  source?: string
  target?: string
  edgeId?: string
  label?: string
}

interface Output {
  title: string
  edge?: Edge
  label?: string
}

function outputs(workflow: Workflow, node: WorkflowNode): Output[] {
  const edges = workflow.edges.filter((e) => e.sourceNodeId === node.id)
  if (node.type === 'condition') {
    return ['match', 'otherwise'].map((label) => ({
      label,
      title: label === 'match' ? 'Koşul sağlanırsa' : 'Koşul sağlanmazsa',
      edge: edges.find((e) => sourceHandleFor(node, e.label) === 'source-' + label),
    }))
  }
  const entries: Output[] = edges.map((edge) => ({
    edge,
    title: conditionBranchLabel(edge, node) || 'Çıkış',
  }))
  if (!edges.length || (node.type === 'automation' && node.config.kind !== 'set')) {
    entries.push({ title: 'Yeni bağlantı' })
  }
  return entries
}

export function ConnectionEditor({
  workflow,
  initial,
  close,
}: {
  workflow: Workflow
  initial: ConnectionSelection
  close: (message?: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [choice, select] = useState(initial)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  function choose(next: ConnectionSelection) {
    fail('')
    select(next)
  }

  const sources = workflow.nodes.filter((n) => n.type !== 'end')
  const source =
    sources.find((n) => n.id === choice.source) ??
    sources.find((n) => !workflow.edges.some((e) => e.sourceNodeId === n.id)) ??
    sources[0]
  const slots = source ? outputs(workflow, source) : []
  const slot =
    slots.find((o) => o.edge?.id === choice.edgeId && !!choice.edgeId) ??
    slots.find((o) => !o.edge && o.label === choice.label) ??
    slots.find((o) => !o.edge) ??
    slots[0]
  const existing = slot?.edge
  const targets = workflow.nodes.filter(
    (n) =>
      n.type !== 'start' &&
      n.id !== source?.id &&
      !workflow.edges.some((e) => e.sourceNodeId === source?.id && e.targetNodeId === n.id),
  )
  const target = targets.find((n) => n.id === choice.target)
  function name(id: string) {
    const index = workflow.nodes.findIndex((n) => n.id === id)
    if (index === -1) return 'Bilinmeyen düğüm'
    const node = workflow.nodes[index]
    const title = nodeDisplayLabel(node)
    const type = nodeTypeShortLabel(node)
    return index + 1 + '. ' + title + (title === type ? '' : ' (' + type + ')')
  }
  async function save(remove = false) {
    if (busy || !source || (!remove && !target)) return
    const workflowId = workflow.id
    if (remove && (!existing || !window.confirm('Bu bağlantı kaldırılsın mı? Düğümler korunur.'))) return
    wait(true)
    fail('')
    try {
      if (remove && existing) {
        await actions.removeWorkflowEdge({ workflowId, edgeId: existing.id })
      } else if (target && existing) {
        await actions.retargetWorkflowEdge({ workflowId, edgeId: existing.id, targetNodeId: target.id })
      } else if (target) {
        await actions.addWorkflowEdge({
          workflowId,
          sourceNodeId: source.id,
          targetNodeId: target.id,
          label: slot.label,
        })
      }
      close(
        remove ? 'Bağlantı kaldırıldı.' : existing ? 'Bağlantı hedefi değiştirildi.' : 'Düğümler bağlandı.',
      )
    } catch (e) {
      fail(errorMessage(e, 'Bağlantı kaydedilemedi.'))
      wait(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="connect-heading"
      className="m-auto max-h-[90dvh] w-[min(448px,94vw)] overflow-auto rounded-xl border border-(--border) bg-(--bg-sidebar) p-5 text-[13px] text-(--fg-1) backdrop:bg-black/60"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <h2 id="connect-heading" className="text-base font-semibold">
          Düğümleri bağla
        </h2>
        <Button
          variant="ghost"
          disabled={busy}
          aria-label="Bağlantı penceresini kapat"
          onClick={() => close()}
        >
          <X size={16} />
        </Button>
      </div>
      <fieldset disabled={busy} className="mt-3 min-w-0 space-y-3 text-xs text-(--fg-2)">
        <label className="grid gap-1">
          Kaynak düğüm
          <select
            className={inputClass()}
            value={source?.id ?? ''}
            onChange={(e) => choose({ source: e.target.value })}
          >
            {sources.map((n) => (
              <option key={n.id} value={n.id}>
                {name(n.id)}
              </option>
            ))}
          </select>
        </label>
        {source?.type === 'condition' && (
          <p className="break-words text-(--fg-1)">{conditionRuleSummary(source, workflow)}</p>
        )}
        {slots.length > 1 && (
          <label className="grid gap-1">
            Çıkış dalı
            <select
              className={inputClass()}
              value={slots.indexOf(slot)}
              onChange={(e) => {
                const next = slots[Number(e.target.value)]
                choose({ source: source.id, edgeId: next.edge?.id, label: next.label })
              }}
            >
              {slots.map((o, i) => (
                <option key={i} value={i}>
                  {o.title}
                  {o.edge ? ' / ' + name(o.edge.targetNodeId) : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {existing && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-(--border) bg-(--surface) p-3">
            <div className="min-w-0 flex-1 break-words">
              Mevcut hedef<p className="mt-1 text-(--fg-1)">{name(existing.targetNodeId)}</p>
            </div>
            <Button variant="ghost" onClick={() => save(true)}>
              <Unlink size={14} />
              Bağlantıyı kaldır
            </Button>
          </div>
        )}
        <label className="grid gap-1">
          Hedef düğüm
          <select
            disabled={!targets.length}
            className={inputClass()}
            value={target?.id ?? ''}
            onChange={(e) => choose({ ...choice, target: e.target.value })}
          >
            <option value="">Hedef seçin</option>
            {targets.map((n) => (
              <option value={n.id} key={n.id}>
                {name(n.id)}
              </option>
            ))}
          </select>
        </label>
        <p>
          {!source || !targets.length
            ? 'Uygun hedef yok. Yeni bir düğüm ekleyin veya başka bir çıkış seçin.'
            : existing
              ? 'Değişikliği kaydettiğinizde bu çıkış yalnızca yeni hedefe gidecek.'
              : 'Sağdaki çıkış noktasını hedef düğümün üzerine de sürükleyebilirsiniz.'}
        </p>
        {error && (
          <p role="alert" className="text-(--rejected)">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={() => close()}>
            Vazgeç
          </Button>
          <Button variant="primary" disabled={!target || !source || busy} onClick={() => save()}>
            {existing ? 'Hedefi değiştir' : 'Bağla'}
            <ArrowRight size={14} />
          </Button>
        </div>
      </fieldset>
    </dialog>
  )
}
