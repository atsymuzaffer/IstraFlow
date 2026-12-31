import { processCatalog } from '../lib/processCatalog'
import { hasRole, isActive } from '../domain/access'
import { countLabel, t } from '../lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ClipboardList, Plus } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'
import { Button } from '../components/ui/Button'
import { ViewHeader } from '../components/shell/ViewHeader'
import { RequestRow } from '../components/requests/RequestRow'
import { NewRequestPanel } from '../components/requests/NewRequestPanel'
import { RequestActions } from '../components/requests/RequestActions'
import { RequestDetail } from '../components/requests/RequestDetail'
import { team, workflowService } from '../domain/client'
import { useDomainState } from '../state/useDomainState'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { useUiStore } from '../state/uiStore'
import { inputClass } from '../components/ui/controls'
import { requestTitle } from '../lib/requests'
import { requestStatusLabel } from '../lib/trLabels'
import type { Request, RequestStatus } from '../domain/types'

type StatusFilter = 'all' | RequestStatus

const STATUS_FILTERS: RequestStatus[] = ['in-progress', 'approved', 'rejected', 'failed']
if (team) STATUS_FILTERS.push('cancelled')
const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: t('Tümü') },
  ...STATUS_FILTERS.map((id) => ({ id: id as StatusFilter, label: requestStatusLabel(id) })),
]

// A direct launch gets the full workspace. Keep all fields and submission
// identifiers local to this launch, even if the same process is reopened.
export function RequestsView() {
  const { workflows } = useDomainState()
  const { persona } = useSelectedPersona()
  const launch = useUiStore(s => s.launch)
  const setView = useUiStore(s => s.setView)
  const openRequest = useUiStore(s => s.openRequest)
  if (!team || !launch || !hasRole(persona, 'Requester')) return <RequestBrowser />
  return (
    <>
      <ViewHeader title={t('Süreç başlat')} />
      <div key={launch.sequence} className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl">
          <NewRequestPanel
            initialId={launch.id}
            initialDraft={launch.draftValues}
            mail={launch.mail}
            workflows={processCatalog(workflows, persona)}
            actor={persona}
            onCancel={() => setView(launch.mail ? 'home' : 'requests')}
            onCreated={openRequest}
          />
        </div>
      </div>
    </>
  )
}

/**
 * Requests view — master–detail per DESIGN.md §9: 320px list column
 * (--bg-sidebar) + detail pane. "Yeni Talep" opens the creation flow as a
 * dedicated panel state (not a modal). The detail pane renders the service
 * read model exposed by the service; no workflow rules live in this view.
 */
function RequestBrowser() {
  const state = useDomainState()
  const { requests, workflows } = state
  const { persona } = useSelectedPersona()
  const active = team ? processCatalog(workflows, persona) : workflows.filter(isActive)
  const canSubmit = !team || active.length > 0
  const [query, search] = useState('')
  const [mode, setMode] = useState<'browse' | 'new' | Request>('browse')
  const [filter, setFilter] = useState<StatusFilter>('all')
  const selectedRequestId = useUiStore((s) => s.selectedRequestId)
  const setSelectedRequestId = useUiStore((s) => s.setSelectedRequestId)
  const syncSelectedRequestId = useUiStore((s) => s.syncSelectedRequestId)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(() => selectedRequestId !== null)

  const sorted = useMemo(
    () => [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [requests],
  )
  const filtered = useMemo(
    () => {
      const phrase = query.trim().replace(/^#/, '').toLocaleLowerCase('tr')
      const names = new Map(workflows.map(w => [w.id, w.name]))
      return sorted.filter(r => (filter === 'all' || r.status === filter) && (!phrase ||
        [r.id, requestTitle(r), names.get(r.workflowId)].join(' ').toLocaleLowerCase('tr').includes(phrase)))
    },
    [sorted, filter, query, workflows],
  )
  // An explicit selection survives status filtering: when it is filtered out
  // the first visible row is only a display fallback and must not overwrite
  // the store, so clearing the filter restores the user's original selection.
  const explicitSelectionExists =
    selectedRequestId !== null && sorted.some((r) => r.id === selectedRequestId)
  const selected = filtered.find((r) => r.id === selectedRequestId) ?? filtered[0] ?? null
  const selectedDetail = selected
    ? workflowService.getRequestDetail(selected.id)
    : undefined
  const filterEmpty = filtered.length === 0 && requests.length > 0
  const showMobileDetail = mode !== 'browse' || mobileDetailOpen || requests.length === 0
  const workflowName = (id: string) =>
    workflows.find((w) => w.id === id)?.name

  // A list filter can change the selected row while the editor is open.
  // Keep the source request fixed until this resubmission is finished.
  const source = typeof mode === 'object' ? mode : undefined
  const workflowId = source?.workflowId ?? selected?.workflowId
  const family = workflows.find(w => w.id === workflowId)?.familyId ?? workflowId
  const related = active.filter(w => (w.familyId ?? w.id) === family)
  const correcting = source && state.executions.some(e=>e.requestId===source.id && e.returned && e.status==='running')
  const returned = selectedDetail?.execution?.returned && selectedDetail.execution.status==='running'
  const available = correcting ? workflows.filter(w=>w.id===source.workflowId) : source ? related : active
  const execution=selectedDetail?.execution
  const canCancel = !!execution && !state.executions.some(e => e.parent?.executionId === execution.id)
    && !selectedDetail?.history.some(h => execution.workflowSnapshot.nodes.some(n =>
      n.id === h.nodeId && (n.type === 'sql' || (n.type === 'automation' && n.config.kind === 'http')),
    ))
  const retryable = selected && canCancel && !execution?.parent && ['cancelled','rejected','failed'].includes(selected.status)
    && related.length === 1 && !requests.some(r => r.sourceId === selected.id)
  const workflow = available.length === 1 ? available[0] : undefined

  useEffect(() => {
    if (explicitSelectionExists) return
    if (selected && selected.id !== selectedRequestId) {
      syncSelectedRequestId(selected.id)
    }
  }, [selected, selectedRequestId, explicitSelectionExists, syncSelectedRequestId])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader
        title={t('Talepler')}
        meta={
          <span className="flex items-center gap-3 text-xs text-(--fg-2)">
            {workflow && <span className="max-w-48 truncate max-[639px]:hidden">{workflow.name}</span>}
            <span>{countLabel(requests.length, 'talep')}</span>
          </span>
        }
        actions={
          canSubmit && mode === 'browse' ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setMode('new')
                setMobileDetailOpen(true)
              }}
            >
              <Plus size={14} aria-hidden="true" />
              {t('Yeni Talep')}
            </Button>
          ) : undefined
        }
      />

      <div className="flex min-h-0 flex-1 max-[1023px]:flex-col">
        {/* List column — 320px, --bg-sidebar (DESIGN.md §9). */}
        <div
          role="region"
          aria-label={t('Talep listesi')}
          className={`flex w-[320px] flex-none flex-col border-r border-(--border) bg-(--bg-sidebar) max-[1279px]:w-[280px] max-[1023px]:w-full max-[1023px]:border-r-0 ${
            showMobileDetail ? 'max-[1023px]:hidden' : ''
          }`}
        >
          <div className="px-4 pt-3.5 pb-2.5">
            <h2 className="text-[13px] font-semibold text-(--fg-1)">
              {t('Son talepler')}
            </h2>
            {team && <input type="search" className={inputClass()+' mt-2'} value={query}
              placeholder="Numara, başlık veya süreç" aria-label="Taleplerde ara" onChange={e=>search(e.target.value)}/>}
          </div>
          <div className="flex flex-wrap gap-1.5 px-4 pb-3" role="group" aria-label={t('Durum filtresi')}>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`inline-flex min-h-8 items-center rounded-sm border px-2 py-1 text-[11px] font-medium transition-colors ${
                  filter === f.id
                    ? 'border-(--fg-4) bg-(--surface) text-(--fg-1)'
                    : 'border-(--border) bg-(--surface) text-(--fg-2) hover:text-(--fg-1)'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-1.5 overflow-auto px-2 pb-3">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-(--fg-2)">
                {requests.length === 0
                  ? t('Henüz talep yok.')
                  : t('Bu filtrede talep yok.')}
              </p>
            ) : (
              filtered.map((request) => (
                <RequestRow
                  key={request.id}
                  request={request}
                  workflowName={workflowName(request.workflowId)}
                  selected={mode === 'browse' && selected?.id === request.id}
                  onSelect={() => {
                    setSelectedRequestId(request.id)
                    setMode('browse')
                    setMobileDetailOpen(true)
                  }}
                />
              ))
            )}
          </div>
        </div>

        {/* Detail pane — creation panel state or the request detail read model. */}
        <div
          role="region"
          aria-label={t('Talep ayrıntısı')}
          className={`flex min-w-0 flex-1 flex-col ${
            showMobileDetail ? '' : 'max-[1023px]:hidden'
          }`}
        >
          {mode === 'browse' && mobileDetailOpen && selectedDetail && (
            <div className="hidden flex-none items-center border-b border-(--border) px-2 py-1.5 max-[1023px]:flex">
              <Button variant="ghost" size="sm" onClick={() => setMobileDetailOpen(false)}>
                <ArrowLeft size={14} aria-hidden="true" />
                {t('Taleplere dön')}
              </Button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-auto">
            {mode !== 'browse' ? (
              <NewRequestPanel
                source={source} correcting={correcting}
                workflows={available}
                actor={persona}
                onCancel={() => {
                  setMode('browse')
                  setMobileDetailOpen(false)
                }}
                onCreated={(id) => {
                  search('')
                  setFilter('all')
                  setSelectedRequestId(id)
                  setMode('browse')
                  setMobileDetailOpen(true)
                }}
              />
            ) : selectedDetail ? (
              <>
                {team && persona && (
                  <RequestActions canCancel={canCancel} key={selected.id} request={selected}
                    owner={selected.ownerId === persona.id}
                    assigned={workflowService.listPendingApprovals(persona.role, persona.id).some(p => p.requestId === selected.id)}
                    returned={returned}
                    retry={(returned || retryable) && selected.ownerId === persona.id ? () => {
                      setMode(selected)
                      setMobileDetailOpen(true)
                    } : undefined}
                  />
                )}
                <RequestDetail detail={selectedDetail} personas={state.personas} openLinked={id=>{
                  search('')
                  setFilter('all')
                  setSelectedRequestId(id)
                }} />
              </>
            ) : filterEmpty ? (
              <EmptyState
                icon={ClipboardList}
                action={
                  <Button variant="secondary" size="sm" onClick={() => {search(''); setFilter('all')}}>
                    {t('Filtreyi temizle')}
                  </Button>
                }
              >
                {t('Bu filtrede talep yok; tüm talepler için filtreyi temizleyin.')}
              </EmptyState>
            ) : !canSubmit ? (
              <EmptyState icon={ClipboardList}>{t('Henüz görüntüleyebileceğiniz talep yok.')}</EmptyState>
            ) : (
              <EmptyState
                icon={ClipboardList}
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setMode('new')
                      setMobileDetailOpen(true)
                    }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    {t('Yeni Talep')}
                  </Button>
                }
              >
                {t('Henüz talep yok; ilk talebinizi Yeni Talep ile oluşturun.')}
              </EmptyState>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
