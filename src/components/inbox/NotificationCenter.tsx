import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck, ChevronDown, ChevronUp, Clock3 } from 'lucide-react'
import { api, refresh, workflowService } from '../../domain/client'
import { listPendingApprovals } from '../../domain/engine'
import type { Notice } from '../../domain/notifications'
import { formatDateTime } from '../../lib/format'
import { useUiStore } from '../../state/uiStore'
import { Button } from '../ui/Button'

export function NotificationCenter({ userId, events }: { userId: string; events: number }) {
  const [open, toggle] = useState(false)
  const [items, show] = useState<Notice[]>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const latest = useRef(0)
  const { setView, setSelectedApprovalExecutionId, openRequest } = useUiStore()

  useEffect(() => {
    let active = true
    async function load() {
      if (document.hidden || busy) return
      const token = ++latest.current
      try {
        const data = await api('notifications')
        if (!active || token !== latest.current || data?.userId !== userId) return
        show(data.items)
        fail('')
      } catch (e) {
        if (active && token === latest.current) fail((e as Error).message)
      }
    }
    void load()
    const timer = setInterval(load, 30000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [userId, events, busy])

  async function mark(item?: Notice) {
    if (busy || !items) return
    wait(true)
    latest.current++
    fail('')
    try {
      const ids = (item ? [item] : items).filter((n) => !n.read).map((n) => n.id)
      const data = await api('notifications/read', { userId, ids })
      if (data?.userId !== userId) return
      show(data.items)
      if (!item || !(await refresh())) return
      const state = workflowService.getState()
      const actor = state.personas.find((p) => p.id === userId)
      if (!actor || !state.requests.some((r) => r.id === item.requestId))
        throw new Error('Bu görev artık size açık değil.')
      if (
        item.kind !== 'update' &&
        listPendingApprovals(state, actor.role, userId, actor.roles).some(
          (p) => p.executionId === item.executionId,
        )
      ) {
        setView('inbox')
        setSelectedApprovalExecutionId(item.executionId)
      } else openRequest(item.requestId)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const unread = items?.filter((n) => !n.read).length ?? 0
  return (
    <section
      aria-label="Bildirim merkezi"
      className="rounded-lg border border-(--border) bg-(--bg-sidebar)"
    >
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => toggle(!open)}
          className="flex items-center gap-2 rounded-md p-2 text-[13px] font-medium hover:bg-(--surface)"
        >
          <Bell size={16} />
          Bildirimler
          {unread > 0 && (
            <span className="rounded-sm bg-(--surface) px-2 text-xs text-(--accent)">{unread} yeni</span>
          )}
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {open && unread > 0 && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => mark()}>
            <CheckCheck size={14} />
            Tümünü okundu say
          </Button>
        )}
      </div>
      {error && (
        <p className="px-4 pb-3 text-xs text-(--rejected)" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="max-h-72 overflow-auto border-t border-(--border)">
          {items?.map((n) => (
            <button
              type="button"
              disabled={busy}
              key={n.id}
              onClick={() => mark(n)}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 border-b border-(--border) px-4 py-3 text-left last:border-0 hover:bg-(--surface)"
            >
              <span
                className={'size-2 rounded-full ' + (n.read ? 'bg-(--border)' : 'bg-(--accent)')}
                aria-label={n.read ? 'Okundu' : 'Yeni'}
              />
              <span className="min-w-0 flex-1 basis-44 space-y-1 wrap-anywhere">
                <span className="block text-[13px] font-medium">{n.title}</span>
                <span
                  className={
                    'flex items-center gap-1 text-xs ' +
                    (n.kind === 'late'
                      ? 'text-(--rejected)'
                      : n.kind === 'soon'
                        ? 'text-(--pending)'
                        : 'text-(--fg-2)')
                  }
                >
                  {(n.kind === 'late' || n.kind === 'soon') && <Clock3 size={12} />}
                  {n.message}
                </span>
              </span>
              <time className="ml-auto text-[11px] text-(--fg-2)" dateTime={n.at}>
                {formatDateTime(n.at)}
              </time>
            </button>
          ))}
          {!items?.length && (
            <p className="p-4 text-xs text-(--fg-2)">
              {items ? 'Bildiriminiz yok.' : 'Bildirimler yükleniyor…'}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
