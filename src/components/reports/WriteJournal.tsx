import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Database, Search } from 'lucide-react'
import { api, refresh } from '../../domain/client'
import type { JournalEntry, JournalFilter, JournalPage, ReviewDecision } from '../../domain/writeReviews'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { inputClass } from '../ui/controls'
import { WriteDetail } from './WriteDetail'
import { WriteStatusBadge } from './WriteStatusBadge'

const filters: Record<JournalFilter, string> = {
  open: 'İnceleme bekleyen',
  reviewed: 'İncelenen',
  completed: 'Başarılı',
  all: 'Tümü',
}

function keyFor(entry: JournalEntry) {
  return JSON.stringify([entry.execution, entry.node])
}
interface Props {
  userId: string
  round: number
  onUpdate: () => void
}
export function WriteJournal({ userId, round, onUpdate }: Props) {
  const [filter, changeFilter] = useState<JournalFilter>('open')
  const [page, go] = useState(1)
  const [text, type] = useState('')
  const [query, search] = useState('')
  const [selection, select] = useState('')
  const [message, notify] = useState('')
  const [response, receive] = useState<{ key: string; data?: JournalPage; error?: string }>()
  const route = 'reports/writes?' + new URLSearchParams({ filter, page: String(page), query })
  const key = JSON.stringify([userId, round, route])
  useEffect(() => {
    let active = true
    api(route)
      .then((data) => {
        if (active) receive({ key, data })
      })
      .catch((e) => {
        if (active) receive({ key, error: e.message })
      })
    return () => {
      active = false
    }
  }, [route, key])
  const current = response?.key === key ? response : null
  const data = current?.data
  const selected = data?.entries.find((entry) => keyFor(entry) === selection)
  const detail = selected ?? data?.entries[0]
  function reset() {
    select('')
    go(1)
    notify('')
  }
  function saved(decision: ReviewDecision) {
    notify(
      decision === 'note'
        ? 'İnceleme notu kaydedildi.'
        : decision === 'reopen'
          ? 'İnceleme yeniden açıldı.'
          : 'İnceleme kapatıldı. Akış durumu değişmedi.',
    )
    if (decision !== 'note') select('')
    onUpdate()
    void refresh().catch(() => notify('İnceleme kaydedildi. Güncel veriler için sayfayı yenileyin.'))
  }
  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap gap-2"
        role="search"
        aria-label="SQL kayıtları"
        onSubmit={(e) => {
          e.preventDefault()
          reset()
          search(text.trim())
        }}
      >
        <select
          aria-label="İşlem durumu"
          value={filter}
          className={inputClass() + ' sm:max-w-52'}
          onChange={(e) => {
            reset()
            changeFilter(e.target.value as JournalFilter)
          }}
        >
          {Object.entries(filters).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <input
          type="search"
          maxLength={128}
          aria-label="SQL işlemi ara"
          className={inputClass() + ' min-w-0 flex-1'}
          placeholder="Talep, süreç veya tablo ara"
          value={text}
          onChange={(e) => {
            type(e.target.value)
            if (!e.target.value) {
              reset()
              search('')
            }
          }}
        />
        <Button type="submit">
          <Search size={14} aria-hidden />
          Ara
        </Button>
        {query && (
          <Button
            variant="ghost"
            onClick={() => {
              reset()
              type('')
              search('')
            }}
          >
            Temizle
          </Button>
        )}
      </form>
      {message && (
        <p role="status" className="text-(--fg-2)">
          {message}
        </p>
      )}
      {!current && (
        <p role="status" className="text-(--fg-2)">
          SQL işlemleri yükleniyor…
        </p>
      )}
      {current?.error && (
        <p role="alert" className="text-(--rejected)">
          {current.error}
        </p>
      )}
      {data && !detail && (
        <EmptyState
          icon={Database}
          action={
            filter !== 'all' || query ? (
              <Button
                onClick={() => {
                  reset()
                  type('')
                  search('')
                  changeFilter('all')
                }}
              >
                Tüm işlemleri göster
              </Button>
            ) : undefined
          }
        >
          {query
            ? 'Bu aramayla eşleşen işlem yok.'
            : filter === 'open'
              ? 'İnceleme bekleyen SQL işlemi yok.'
              : 'Bu görünümde SQL işlemi yok.'}
        </EmptyState>
      )}
      {data && detail && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section
            aria-label="SQL işlem listesi"
            className={'min-w-0 space-y-1.5 ' + (selected ? 'max-lg:hidden' : '')}
          >
            <div className="mb-3 flex min-h-8 items-center gap-2">
              <span role="status" className="mr-auto text-xs tabular-nums text-(--fg-2)">
                {data.start + 1}–{data.start + data.entries.length} / {data.total}
              </span>
              {data.pages > 1 && (
                <>
                  <Button
                    aria-label="Önceki sayfa"
                    disabled={data.page === 1}
                    onClick={() => {
                      go(data.page - 1)
                      select('')
                    }}
                  >
                    <ChevronLeft size={14} aria-hidden />
                  </Button>
                  <Button
                    aria-label="Sonraki sayfa"
                    disabled={data.page === data.pages}
                    onClick={() => {
                      go(data.page + 1)
                      select('')
                    }}
                  >
                    <ChevronRight size={14} aria-hidden />
                  </Button>
                </>
              )}
            </div>
            {data.entries.map((entry) => (
              <button
                type="button"
                key={keyFor(entry)}
                onClick={() => select(keyFor(entry))}
                aria-current={detail === entry ? 'true' : undefined}
                className={
                  'block w-full space-y-2 rounded-md border border-(--border) p-3 text-left hover:bg-(--surface) ' +
                  (detail === entry
                    ? 'lg:bg-(--surface) lg:shadow-[inset_2px_0_0_var(--accent)]'
                    : 'bg-(--bg-sidebar)')
                }
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <WriteStatusBadge entry={entry} />
                  <span className="text-xs text-(--fg-2)">#{entry.request.slice(-6)}</span>
                </span>
                <span className="block truncate font-semibold">
                  {entry.workflow} / {entry.label}
                </span>
                <span className="flex flex-wrap justify-between gap-1 text-xs text-(--fg-2)">
                  <span className="min-w-0 truncate">
                    {entry.operation} {entry.table}
                  </span>
                  <time dateTime={entry.started}>
                    {new Date(entry.started).toLocaleString('tr', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </time>
                </span>
              </button>
            ))}
          </section>
          <div className={'min-w-0 ' + (!selected ? 'max-lg:hidden' : '')}>
            <WriteDetail
              key={keyFor(detail) + detail.latest}
              entry={detail}
              userId={userId}
              onBack={() => select('')}
              onSaved={saved}
            />
          </div>
        </div>
      )}
    </div>
  )
}
