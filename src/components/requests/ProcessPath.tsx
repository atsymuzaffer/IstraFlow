import { ArrowRight, ChevronRight, CircleCheck, CircleDot, CircleX } from 'lucide-react'
import { nodeById } from '../../domain/engine'
import type { Execution } from '../../domain/types'
import { nodeDisplayLabel } from '../../lib/workflowNodes'
import { roleLabel } from '../../lib/trLabels'
import { useDomainState } from '../../state/useDomainState'
import { useUiStore } from '../../state/uiStore'
import { StatusBadge } from './StatusBadge'

export function ProcessPath({
  execution,
  openLinked,
}: {
  execution: Execution
  openLinked?: (id: string) => void
}) {
  const { executions, requests, workflows } = useDomainState()
  const open = useUiStore((s) => s.openRequest)
  const graph = execution.workflowSnapshot
  const links = executions.filter(
    (e) => e.parent?.executionId === execution.id || e.id === execution.parent?.executionId,
  )
  if (!links.length && !graph.nodes.some((n) => n.type === 'automation')) return null
  const path = [...execution.steps]
  if (execution.currentNodeId && path.at(-1) !== execution.currentNodeId) path.push(execution.currentNodeId)
  const waiting = links.filter((e) => e.parent?.executionId === execution.id && e.parent.wait)
  return (
    <section className="mb-6" aria-label="Akış yolu">
      <h3 className="mb-2 text-[13px] font-semibold text-(--fg-1)">Akış yolu</h3>
      <ol className="flex flex-wrap gap-y-2 text-xs leading-5 text-(--fg-2)">
        {path.map((id, i) => {
          const last = i === path.length - 1
          const running = last && execution.status === 'running'
          const stopped = last && !running && execution.status !== 'approved'
          const Icon = running ? CircleDot : stopped ? CircleX : CircleCheck
          return (
            <li
              className="flex min-w-0 items-center gap-1.5 pr-1.5"
              key={i}
              aria-current={running ? 'step' : undefined}
            >
              {i > 0 && <ArrowRight aria-hidden size={13} className="shrink-0" />}
              <Icon
                aria-hidden
                size={14}
                className={
                  'shrink-0 ' +
                  (running ? 'text-(--running)' : stopped ? 'text-(--rejected)' : 'text-(--approved)')
                }
              />
              <span className="sr-only">{running ? 'Bekliyor' : stopped ? 'Durdu' : 'Tamamlandı'}</span>
              <span className={'wrap-anywhere ' + (last ? 'font-semibold text-(--fg-1)' : '')}>
                {nodeDisplayLabel(nodeById(graph, id))}
              </span>
            </li>
          )
        })}
      </ol>
      {links.length > 0 && (
        <>
          <div className="mt-4 mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-(--fg-1)">Bağlı talepler</h3>
            {waiting.length > 0 && (
              <span className="text-xs text-(--fg-2)">
                Beklenen işlerden {waiting.filter((e) => e.status === 'approved').length} / {waiting.length}{' '}
                onaylandı
              </span>
            )}
          </div>
          <div className="divide-y divide-(--border) overflow-hidden rounded-lg border border-(--border) bg-(--surface)">
            {links.map((e) => {
              const request = requests.find((r) => r.id === e.requestId)
              if (!request) return null
              const parent = e.id === execution.parent?.executionId
              const workflow = workflows.find((w) => w.id === e.workflowId)
              const step = nodeById(e.workflowSnapshot, e.currentNodeId)
              const title = parent ? workflow?.name : e.parent?.name
              return (
                <button
                  key={e.id}
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-(--bg)"
                  onClick={() => (openLinked ?? open)(e.requestId)}
                >
                  <span className="grid min-w-0 grow gap-1">
                    <span className="truncate text-[13px] font-medium text-(--fg-1)">
                      {title} <span className="text-xs text-(--fg-3)">#{request.id.slice(-6)}</span>
                    </span>
                    <span className="text-xs text-(--fg-2)">
                      {[
                        parent ? 'Ana süreç' : e.parent?.wait ? 'Zorunlu kol' : 'Bağımsız kol',
                        workflow?.name !== title && workflow?.name,
                        e.status === 'running' &&
                          (e.returned
                            ? 'Başvuranda'
                            : step?.type === 'approval'
                              ? roleLabel(step.config.role)
                              : step?.label),
                      ]
                        .filter(Boolean)
                        .join(' / ')}
                    </span>
                  </span>
                  <StatusBadge status={request.status} />
                  <ChevronRight size={14} className="shrink-0 text-(--fg-2)" aria-hidden />
                </button>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
