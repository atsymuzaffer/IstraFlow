import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { t } from '../../lib/i18n'
import type { QueueFilter, queuePage } from '../../lib/taskQueue'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

interface QueueControlsProps {
  filter: QueueFilter
  onChange: (next: QueueFilter) => void
  result: ReturnType<typeof queuePage>
}

export function QueueControls({ filter, onChange, result }: QueueControlsProps) {
  const { processes, page, last, total, start, rows } = result
  const { query, process } = filter
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <label
          className="relative min-w-0 flex-[1_1_160px]"
          title={t('Başlık, talep numarası, süreç, gönderen, adım veya rol')}
        >
          <Search
            aria-hidden="true"
            size={14}
            className="pointer-events-none absolute top-2.5 left-2.5 text-(--fg-3)"
          />
          <input
            type="search"
            aria-label={t('İş ara')}
            placeholder={t('İş ara')}
            value={query}
            className={inputClass() + ' pl-8'}
            onChange={(e) => onChange({ query: e.target.value, process })}
          />
        </label>
        {(processes.length > 1 || process) && (
          <select
            aria-label={t('Sürece göre filtrele')}
            className={inputClass() + ' min-w-0 flex-[1_1_170px] truncate'}
            value={process}
            onChange={(e) => onChange({ query, process: e.target.value })}
          >
            <option value="">{t('Tüm süreçler')}</option>
            {process && !processes.some(([id]) => id === process) && (
              <option value={process}>{t('Süreçte iş kalmadı')}</option>
            )}
            {processes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>
      {(last > 0 || query || process || !total) && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-auto text-xs text-(--fg-2) tabular-nums" role="status">
            {total ? (
              <>
                {start + 1}–{start + rows.length} / {total}
              </>
            ) : (
              t('Bu filtrede iş yok.')
            )}
          </span>
          {(query || process) && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ query: '', process: '' })}>
              {t('Temizle')}
            </Button>
          )}
          {last > 0 && (
            <>
              <Button
                size="sm"
                aria-label={t('Önceki sayfa')}
                disabled={!page}
                onClick={() => onChange({ ...filter, page: page - 1 })}
              >
                <ChevronLeft aria-hidden="true" size={14} />
              </Button>
              <Button
                size="sm"
                aria-label={t('Sonraki sayfa')}
                disabled={page === last}
                onClick={() => onChange({ ...filter, page: page + 1 })}
              >
                <ChevronRight aria-hidden="true" size={14} />
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
