import { t } from '../lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Clock3, Search } from 'lucide-react'
import { ViewHeader } from '../components/shell/ViewHeader'
import { Button } from '../components/ui/Button'
import { inputClass } from '../components/ui/controls'
import { useDomainState } from '../state/useDomainState'
import { useUiStore } from '../state/uiStore'
import { overview, searchHistory } from '../lib/activity'
import { formatDateTime, formatRequestTime } from '../lib/format'
import { roleLabel } from '../lib/trLabels'

import type { HistoryEventType } from '../domain/types'

const labels: Record<HistoryEventType, string> = {
  automated:'Süreç işlemi tamamlandı', 'timer-fired':'Bekleme süresi doldu',
  returned:'Düzeltmeye gönderildi', corrected:'Düzeltildi', 'sql-written':'SQL işlemi tamamlandı', submitted: t('Talep oluşturuldu'), approved: t('Onay verildi'), rejected: t('Reddedildi'),
  cancelled: t('Geri çekildi'), failed: t('Süreç hatası'), commented: t('Yorum eklendi'),
  claimed: 'Görev üstlenildi', delegated: t('Devredildi'), attached: t('Dosya eklendi'), completed: t('Tamamlandı'),
  'node-entered': t('Adıma geçildi'),
}

export function OverviewView() {
  const state = useDomainState()
  const openRequest = useUiStore(s => s.openRequest)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(30)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])
  const { queues, pending, late } = overview(state, now)
  const results = useMemo(() => searchHistory(state, query), [state, query])
  const stats = [
    [t('Görünen talepler'), state.requests.length],
    [t('Bekleyen onaylar'), pending],
    ['Süresi geçenler', late],
  ]
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader title={t('Genel bakış')} />
      <div className="min-h-0 overflow-auto">
        <div className="mx-auto flex max-w-[880px] flex-col gap-6 px-4 py-6">
          <dl className="flex flex-wrap gap-x-12 gap-y-4">
            {stats.map(([title, number]) => (
              <div key={title}>
                <dt className="text-xs text-(--fg-2)">{title}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{number}</dd>
              </div>
            ))}
          </dl>
          <section>
            <h2 className="mb-2 text-base font-semibold">{t('Onay süreleri')}</h2>
            {!queues.length && <p className="text-(--fg-2)">{t('Bekleyen onay yok.')}</p>}
            {queues.map(queue => (
              <div key={queue.role} className="flex flex-wrap items-center gap-2 border-t border-(--border) py-3">
                <Clock3 size={16} aria-hidden />
                <span>{roleLabel(queue.role)}</span>
                <span className="text-xs text-(--fg-2)">{queue.count} {t('bekliyor')}</span>
                <span className="ml-auto text-xs text-(--fg-2)">{t('En eski kayıt')} {formatRequestTime(queue.oldest, now)}</span>
                {queue.late && <span className="text-xs text-(--pending)">{t('Gecikme var')}</span>}
              </div>
            ))}
          </section>
          <section>
            <h2 className="mb-3 text-base font-semibold">{t('İşlem geçmişi')}</h2>
            <label className="relative mb-3 block">
              <Search size={16} className="absolute top-2.5 left-3 text-(--fg-2)" aria-hidden />
              <input className={inputClass() + ' pl-10!'} value={query} type="search"
                aria-label={t('Geçmişte ara')} placeholder={t('Talep, kişi, yorum veya dosya ara')}
                onChange={e => { setQuery(e.target.value); setLimit(30) }} />
            </label>
            {results.length === 0 && <p className="text-(--fg-2)">{query ? t('Eşleşen işlem yok.') : t('Henüz işlem yok.')}</p>}
            {results.slice(0, limit).map(({ event, request, title }) => (
              <button className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-(--border) px-2 py-3 text-left hover:bg-(--surface)"
                key={event.id} onClick={() => openRequest(request.id)}>
                <span className="max-w-full truncate font-medium">{title}</span>
                <span className="wrap-anywhere text-xs text-(--fg-2)">{event.actor} / {String(event.data?.actionLabel ?? event.data?.outcome ?? labels[event.type])}</span>
                <time dateTime={event.at} className="ml-auto text-xs text-(--fg-2)">{formatDateTime(event.at)}</time>
                {!!event.data?.comment && <span className="basis-full truncate text-xs text-(--fg-2)">{String(event.data.comment)}</span>}
              </button>
            ))}
            {results.length > limit && <Button onClick={() => setLimit(limit + 30)}>{t('Daha fazla göster')}</Button>}
          </section>
        </div>
      </div>
    </div>
  )
}
