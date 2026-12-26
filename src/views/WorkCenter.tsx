import { useEffect, useState } from 'react'
import { ArrowUpRight, Inbox, Plus, Workflow, Pin, FilePenLine } from 'lucide-react'
import { NotificationCenter } from '../components/inbox/NotificationCenter'
import { ViewHeader } from '../components/shell/ViewHeader'
import { Button } from '../components/ui/Button'
import { inputClass } from '../components/ui/controls'
import { useUiStore } from '../state/uiStore'
import { useDomainState } from '../state/useDomainState'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { hasRole, inAudience } from '../domain/access'
import { listPendingApprovals, overdue } from '../domain/engine'
import { requestTitle } from '../lib/requests'
import { requestStatusLabel } from '../lib/trLabels'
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
  const [query, search] = useState('')
  const [queue, filter] = useState<Queue>('all')
  const [now, tick] = useState(() => Date.now())
  const [ready, loaded] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [favorites, update] = useState<Favorites>({ pinned: [], drafts: {} })
  const canStart = hasRole(persona, 'Requester')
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
        filter('mine')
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
  const shown = tasks.filter(
    (item) =>
      queue === 'all' ||
      (queue === 'mine' ? item.personal : queue === 'shared' ? !item.personal : item[queue]),
  )
  const corrections = state.requests.filter(
    (r) =>
      r.ownerId === persona.id &&
      state.executions.some((e) => e.requestId === r.id && e.returned && e.status === 'running'),
  )
  const catalog = state.workflows
    .filter(
      (w) =>
        inAudience(persona, w) &&
        (!w.lifecycle || w.lifecycle === 'active') &&
        [w.name, w.description, w.audience?.department]
          .join(' ')
          .toLocaleLowerCase('tr')
          .includes(query.trim().toLocaleLowerCase('tr')),
    )
    .sort((a, b) => Number(favorites.pinned.includes(b.id)) - Number(favorites.pinned.includes(a.id)))
  const events = [...state.historyEvents].reverse()
  const recent = [
    ...new Map(
      events.map((event) => [event.executionId, state.executions.find((e) => e.id === event.executionId)]),
    ).values(),
  ].slice(0, 10)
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
          <NotificationCenter key={persona.id} userId={persona.id} events={state.historyEvents.length} />
          {error && (
            <p role="alert" className="text-(--rejected)">
              {error}
            </p>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className={panel + ' min-w-0'}>
              <h3 className="flex items-center gap-2 font-semibold">
                <Inbox size={16} />
                {t('Bekleyen işlerim')}{' '}
                <span className="ml-auto text-(--pending)">{items.length + corrections.length}</span>
              </h3>
              {!!items.length && (
                <div className="flex flex-wrap gap-1" role="group" aria-label="İş filtresi">
                  {(Object.keys(queues) as Queue[]).map((q) => (
                    <Button
                      key={q}
                      size="sm"
                      aria-pressed={q === queue}
                      variant={q === queue ? 'secondary' : 'ghost'}
                      onClick={() => filter(q)}
                    >
                      {queues[q]}
                    </Button>
                  ))}
                </div>
              )}
              {(queue === 'all' || queue === 'mine' || !items.length) &&
                corrections.map((r) => (
                  <button key={r.id} className={row} onClick={() => openRequest(r.id)}>
                    <span>{requestTitle(r)}</span>
                    <span>Düzeltme bekliyor</span>
                  </button>
                ))}
              {!items.length && !corrections.length && (
                <p className="py-4 text-center text-(--fg-2)">{t('Bekleyen işiniz yok.')}</p>
              )}
              {items.length > 0 && !shown.length && (queue !== 'mine' || !corrections.length) && (
                <p className="text-xs text-(--fg-2)">Bu filtrede görev yok.</p>
              )}
              {shown.map((item) => (
                <div key={item.execution.id} className={row + ' flex-wrap'}>
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{requestTitle(item.request)}</p>
                    <p className="text-xs text-(--fg-2)">
                      {item.node.label} / {item.submitter}
                    </p>
                    <span
                      className={
                        item.late || item.today ? 'text-xs text-(--pending)' : 'text-xs text-(--fg-2)'
                      }
                    >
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
              ))}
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
                {catalog.map((w) => {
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
                {!catalog.length && <p>{t('Henüz kayıt yok.')}</p>}
              </div>
            )}
            <div className={panel + (canStart ? ' lg:col-span-2' : '')}>
              <h3 className="font-semibold">{t('Son hareketler')}</h3>
              {!recent.length && <p className="text-(--fg-2)">{t('Henüz kayıt yok.')}</p>}
              {recent.map((e) => {
                const r = state.requests.find((r) => r.id === e?.requestId)
                if (!r || !e) return null
                const last = events.find((h) => h.executionId === e.id && h.actor !== 'system')
                return (
                  <button key={r.id} className={row} onClick={() => openRequest(r.id)}>
                    <span className="min-w-0 break-words">
                      {requestTitle(r)}
                      <span className="block text-xs text-(--fg-2)">
                        {last?.actor} / {new Date(last?.at ?? e.updatedAt).toLocaleString('tr')}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs">{requestStatusLabel(r.status)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
