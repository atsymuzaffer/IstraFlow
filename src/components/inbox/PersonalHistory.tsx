import { useState } from 'react'
import type { AppState, Persona } from '../../domain/types'
import { historyFilters, personalHistory, type HistoryTab } from '../../lib/participation'
import { requestTitle } from '../../lib/requests'
import { requestStatusLabel } from '../../lib/trLabels'
import { inputClass } from '../ui/controls'
import { Button } from '../ui/Button'

export function PersonalHistory({
  state,
  actor,
  open,
}: {
  state: AppState
  actor: Persona
  open: (id: string) => void
}) {
  const [tab, choose] = useState<HistoryTab>('recent')
  const [query, search] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, show] = useState(10)
  const events = personalHistory(state, actor, tab, query, from, to)
  return (
    <>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="İş geçmişi">
        {(Object.keys(historyFilters) as HistoryTab[]).map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? 'secondary' : 'ghost'}
            aria-pressed={tab === t}
            onClick={() => {
              choose(t)
              show(10)
            }}
          >
            {historyFilters[t]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2 text-xs text-(--fg-2)">
        <label className="grid min-w-0 flex-1 gap-1">
          Gönderen veya talep
          <input
            type="search"
            className={inputClass()}
            value={query}
            placeholder="Ad, başlık veya numara"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label className="grid gap-1">
          Başlangıç
          <input
            type="date"
            max={to || undefined}
            className={inputClass()}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="grid gap-1">
          Bitiş
          <input
            type="date"
            min={from || undefined}
            className={inputClass()}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <Button
          variant="ghost"
          onClick={() => {
            search('')
            setFrom('')
            setTo('')
          }}
        >
          Temizle
        </Button>
      </div>
      {from && to && from > to ? (
        <p role="alert">Bitiş tarihi başlangıçtan önce olamaz.</p>
      ) : (
        !events.length && <p className="text-(--fg-2)">Bu görünümde kayıt yok.</p>
      )}
      {events.slice(0, limit).map(({ request, last, sender, step }) => (
        <button
          key={request.id}
          onClick={() => open(request.id)}
          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-(--border) bg-(--surface) p-3 text-left hover:border-(--border-hover)"
        >
          <span className="min-w-0 break-words">
            {requestTitle(request)}
            <span className="block text-xs text-(--fg-2)">
              {sender} / {step || last.actor} / {new Date(last.at).toLocaleString('tr')}
            </span>
            {tab === 'comments' && (
              <span className="line-clamp-2 text-xs">{String(last.data?.comment ?? '')}</span>
            )}
          </span>
          <span className="text-xs">{requestStatusLabel(request.status)}</span>
        </button>
      ))}
      {events.length > limit && (
        <Button size="sm" onClick={() => show(limit + 10)}>
          Daha fazla göster
        </Button>
      )}
    </>
  )
}
