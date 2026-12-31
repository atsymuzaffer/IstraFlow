import { MailQueue } from '../components/inbox/MailQueue'
import { WorkPlan, PlanSwitch, type PlanMode } from '../components/inbox/WorkPlan'
import { Schedules } from '../components/inbox/Schedules'
import { PersonalHistory } from '../components/inbox/PersonalHistory'
import { useEffect, useState } from 'react'
import { ArrowUpRight, Inbox, Plus, Workflow, Pin, FilePenLine } from 'lucide-react'
import { QueueControls } from '../components/inbox/QueueControls'
import { emptyQueueFilter, queuePage } from '../lib/taskQueue'
import { NotificationCenter } from '../components/inbox/NotificationCenter'
import { ViewHeader } from '../components/shell/ViewHeader'
import { Button } from '../components/ui/Button'
import { inputClass } from '../components/ui/controls'
import { useUiStore } from '../state/uiStore'
import { useDomainState } from '../state/useDomainState'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { canStartProcess } from '../domain/access'
import { catalogFolder, processCatalog } from '../lib/processCatalog'
import { listPendingApprovals, overdue } from '../domain/engine'
import { requestTitle } from '../lib/requests'
import { buildInboxItems } from '../lib/inbox'
import { t } from '../lib/i18n'
import { api, sendCommand } from '../domain/client'
import type { InboxItem } from '../lib/inbox'

const queues = { all: 'Tümü', mine: 'Bana atanan', shared: 'Ortak', today: 'Bugün', late: 'Geciken' }
type Queue = keyof typeof queues
interface Favorites {
  pinned: string[]
  drafts: Record<string, string>
}

function describeTask(item: InboxItem, now: number) {
  const { parkedAt, deadline } = item.approval
  const due = new Date(Date.parse(parkedAt) + (deadline ?? 24) * 3600000)
  const late = overdue(parkedAt, now, deadline)
  const personal = !late && !!item.execution.delegateId
  return {
    ...item,
    due,
    late,
    personal,
    today: !late && new Date(now).toDateString() === due.toDateString(),
    claimable: !late && !personal && !item.node.config.parallel?.length,
  }
}

const panel = 'rounded-lg border border-(--border) bg-(--bg-sidebar) p-4 space-y-3'
const row =
  'flex w-full items-center justify-between gap-3 rounded-md border border-(--border) bg-(--surface) p-3 text-left hover:border-(--border-hover)'
export function WorkCenter() {
  const state = useDomainState()
  const { persona } = useSelectedPersona()
  const { startProcess, setView, setSelectedApprovalExecutionId, openRequest } = useUiStore()
  const [mode, setMode] = useState<PlanMode>('list')
  const [taskFilter, setTaskFilter] = useState(emptyQueueFilter)
  const [query, search] = useState('')
  const [queue, filter] = useState<Queue>('all')
  const [now, tick] = useState(() => Date.now())
  const [ready, loaded] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [favorites, update] = useState<Favorites>({ pinned: [], drafts: {} })
  const canStart = state.workflows.some((w) => canStartProcess(persona, w))
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!canStart) return
    let active = true
    api('catalog')
      .then((data) => {
        if (active && data) {
          update(data)
          loaded(true)
        }
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [canStart, persona?.id, state.workflows])
  async function act(action: 'pin' | 'claim' | 'resume', id: string) {
    if (busy) return
    wait(true)
    fail('')
    try {
      if (action === 'claim') {
        await sendCommand({ action: 'claim', requestId: id })
        if (mode === 'list') setTaskFilter(emptyQueueFilter)
        if (mode === 'list' || queue === 'shared') filter('mine')
      } else if (action === 'resume') {
        const { values } = await api('drafts/' + encodeURIComponent(id))
        if (!values) throw new Error('Bu taslak artık mevcut değil.')
        startProcess(id, values)
      } else {
        const pinned = !favorites.pinned.includes(id)
        await api('catalog/' + encodeURIComponent(id), { pinned })
        update((old) => ({
          ...old,
          pinned: pinned ? [...new Set([...old.pinned, id])] : old.pinned.filter((p) => p !== id),
        }))
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (!persona) return null
  const items = buildInboxItems(state, listPendingApprovals(state, persona.role, persona.id))
  const tasks = items.map((i) => describeTask(i, now)).sort((a, b) => a.due.getTime() - b.due.getTime())
  const returned = new Set(
    state.executions.filter((e) => e.returned && e.status === 'running').map((e) => e.requestId),
  )
  const workflows = new Map(state.workflows.map((w) => [w.id, w]))
  const corrections = state.requests
    .filter((r) => r.ownerId === persona.id && returned.has(r.id))
    .map((request) => ({ request, workflow: workflows.get(request.workflowId), submitter: persona.name }))
  const entries = [...corrections, ...tasks]
  const shown = queuePage(
    entries.filter((item) => {
      if (queue === 'all' || !items.length) return true
      if (!('approval' in item)) return queue === 'mine'
      return queue === 'mine' ? item.personal : queue === 'shared' ? !item.personal : item[queue]
    }),
    taskFilter,
  )
  const renderTask = (item: (typeof entries)[number]) =>
    !('approval' in item) ? (
      <button key={item.request.id} className={row} onClick={() => openRequest(item.request.id)}>
        <span className="min-w-0 break-words">{requestTitle(item.request)}</span>
        <span>Düzeltme bekliyor</span>
      </button>
    ) : (
      <div key={item.execution.id} className={row + ' flex-wrap'}>
        <div className="min-w-0 break-words">
          <p className="font-medium">{requestTitle(item.request)}</p>
          <p className="text-xs text-(--fg-2)">
            {item.node.label} / {item.submitter} · #{item.request.id.slice(-6)}
          </p>
          <span className={item.late || item.today ? 'text-xs text-(--pending)' : 'text-xs text-(--fg-2)'}>
            {item.personal ? 'Bana atandı' : 'Ortak'} ·{' '}
            {item.late ? 'Gecikti' : item.today ? 'Bugün bitmeli' : 'Son tarih'} ·{' '}
            {item.due.toLocaleString('tr', { dateStyle: 'short', timeStyle: 'short' })}
          </span>
        </div>
        <div className="flex gap-2">
          {item.claimable && (
            <Button disabled={busy} variant="ghost" onClick={() => act('claim', item.request.id)}>
              Üstlen
            </Button>
          )}
          <Button
            onClick={() => {
              setView('inbox')
              setSelectedApprovalExecutionId(item.execution.id)
            }}
          >
            {t('İşleme al')}
          </Button>
        </div>
      </div>
    )
  const catalog = processCatalog(state.workflows, persona, query).sort(
    (a, b) => Number(favorites.pinned.includes(b.id)) - Number(favorites.pinned.includes(a.id)),
  )
  const folders = new Map<string, typeof catalog>()
  for (const w of catalog) {
    const name = favorites.pinned.includes(w.id) ? 'Sabitlenenler' : catalogFolder(w)
    if (!folders.has(name)) folders.set(name, [])
    folders.get(name)!.push(w)
  }
  return (
    <>
      <ViewHeader
        title={t('İş merkezim')}
        actions={
          canStart && (
            <Button variant="primary" onClick={() => startProcess()}>
              <Plus size={14} />
              {t('Yeni Talep')}
            </Button>
          )
        }
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{persona.name}</h2>
            <span className="text-xs text-(--fg-2)">
              {new Date().toLocaleDateString(document.documentElement.lang, { dateStyle: 'long' })}
            </span>
          </div>
          {canStart && <MailQueue key={persona.id} />}
          <Schedules open={openRequest} />
          <NotificationCenter key={persona.id} userId={persona.id} events={state.historyEvents.length} />
          {error && (
            <p role="alert" className="text-(--rejected)">
              {error}
            </p>
          )}
          <div className={'grid items-start gap-4 ' + (mode === 'list' ? 'lg:grid-cols-2' : 'grid-cols-1')}>
            <div className={panel + ' min-w-0'}>
              <h3 className="flex items-center gap-2 font-semibold">
                <Inbox size={16} />
                {t('Bekleyen işlerim')}{' '}
                <span className="ml-auto text-(--pending)">{items.length + corrections.length}</span>
              </h3>
              <PlanSwitch mode={mode} change={setMode} />
              {!!items.length && (
                <div className="flex flex-wrap gap-1" role="group" aria-label="İş filtresi">
                  {(Object.keys(queues) as Queue[]).map((q) => (
                    <Button
                      key={q}
                      size="sm"
                      aria-pressed={q === queue}
                      variant={q === queue ? 'secondary' : 'ghost'}
                      onClick={() => {
                        setTaskFilter({ ...taskFilter, page: 0 })
                        filter(q)
                      }}
                    >
                      {queues[q]}
                    </Button>
                  ))}
                </div>
              )}
              {entries.length ? (
                <QueueControls
                  filter={taskFilter}
                  onChange={setTaskFilter}
                  result={mode === 'list' ? shown : { ...shown, rows: shown.matches, start: 0, last: 0 }}
                />
              ) : (
                <p className="py-4 text-center text-(--fg-2)">{t('Bekleyen işiniz yok.')}</p>
              )}
              {mode === 'list' ? (
                shown.rows.map(renderTask)
              ) : (
                <WorkPlan
                  key={persona.id}
                  mode={mode}
                  now={now}
                  items={shown.matches}
                  render={renderTask}
                  busy={busy}
                  claim={(id) => act('claim', id)}
                />
              )}
            </div>
            {canStart && (
              <div className={panel}>
                <h3 className="flex items-center gap-2 font-semibold">
                  <Workflow size={16} />
                  {t('Süreç kataloğu')}
                </h3>
                <input
                  className={inputClass()}
                  aria-label={t('Süreç ara')}
                  placeholder={t('Süreç ara')}
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {[...folders].map(([name, group]) => (
                  <details open key={name} className="space-y-2">
                    <summary className="cursor-pointer text-xs font-medium text-(--fg-2)">
                      {name} ({group.length})
                    </summary>
                    {group.map((w) => {
                      const pinned = favorites.pinned.includes(w.id)
                      const saved = favorites.drafts[w.id]
                      return (
                        <div key={w.id} className="rounded-lg border border-(--border) bg-(--surface) p-2">
                          <div className="flex items-center gap-1">
                            <Button
                              disabled={busy || !ready}
                              aria-pressed={pinned}
                              variant="ghost"
                              className={pinned ? 'text-(--accent)' : ''}
                              aria-label={(pinned ? 'Sabitlemeyi kaldır — ' : 'Sabitle — ') + w.name}
                              onClick={() => act('pin', w.id)}
                            >
                              <Pin size={15} fill={pinned ? 'currentColor' : 'none'} />
                            </Button>
                            <button
                              className="flex min-w-0 flex-1 items-center justify-between gap-2 p-1 text-left"
                              onClick={() => startProcess(w.id)}
                            >
                              <span className="min-w-0 break-words">
                                {w.name}
                                <span className="block text-xs text-(--fg-2)">{w.description}</span>
                              </span>
                              <ArrowUpRight className="shrink-0" size={16} />
                            </button>
                          </div>
                          {saved && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-(--border) pt-2">
                              <Button size="sm" disabled={busy} onClick={() => act('resume', w.id)}>
                                <FilePenLine size={14} />
                                Taslağa dön
                              </Button>
                              <span className="text-xs text-(--fg-2)">
                                {new Date(saved).toLocaleString('tr')}
                              </span>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </details>
                ))}
                {!catalog.length && <p>{t('Henüz kayıt yok.')}</p>}
              </div>
            )}
            <div className={panel + (canStart && mode === 'list' ? ' lg:col-span-2' : '')}>
              <PersonalHistory key={persona.id} actor={persona} state={state} open={openRequest} />
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
