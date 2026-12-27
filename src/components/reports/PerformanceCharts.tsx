import { useState } from 'react'
import { roleLabel } from '../../lib/trLabels'
import { Button } from '../ui/Button'

export interface Performance {
  days: { date: string; started: number; decided: number }[]
  roles: { role: string; waiting: number; late: number }[]
}
const frame = 'min-w-0 rounded-lg border border-(--border) bg-(--surface) p-4 text-xs tabular-nums'
function legend(label: string, color: string) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={'size-2 rounded-sm ' + color} />
      {label}
    </span>
  )
}
export function PerformanceCharts({ days, roles }: Performance) {
  const [late, filter] = useState(false)
  const [selected, choose] = useState('')
  const day = days.find((d) => d.date === selected) ?? days[days.length - 1]
  const peak = Math.max(1, ...days.flatMap((d) => [d.started, d.decided]))
  const visible = roles.filter((r) => !late || r.late)
  const width = Math.max(1, ...visible.map((r) => r.waiting))
  const dateLabel = (date: string) => date.slice(5).split('-').reverse().join('.')
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section aria-label="Başvuru hareketi" className={frame}>
        <h3 className="text-sm font-semibold">Son 7 gün</h3>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-(--fg-2)">
          {legend('Başvuru', 'bg-(--accent)')}
          {legend('Onay ve ret', 'bg-(--approved)')}
          <span className="ml-auto">Türkiye saati</span>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d.date}
              aria-pressed={d === day}
              aria-label={dateLabel(d.date) + ' · ' + d.started + ' başvuru, ' + d.decided + ' karar'}
              className="group min-w-0 rounded-md pt-2 pb-1 text-[11px] text-(--fg-2) hover:bg-(--border) aria-pressed:bg-(--accent)/10 aria-pressed:text-(--fg-1)"
              onClick={() => choose(d.date)}
            >
              <span className="mb-1.5 flex h-24 items-end justify-center gap-0.5 border-b border-(--border)">
                {(
                  [
                    ['started', 'bg-(--accent)'],
                    ['decided', 'bg-(--approved)'],
                  ] as const
                ).map(([key, color]) => (
                  <span
                    key={key}
                    className={'w-1/4 max-w-5 rounded-t-sm ' + color}
                    style={{ height: d[key] ? Math.max(3, (d[key] * 100) / peak) + '%' : 0 }}
                  />
                ))}
              </span>
              {dateLabel(d.date)}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="mt-3 text-(--fg-2)">
          <strong className="text-(--fg-1)">{dateLabel(day.date)}</strong> · {day.started} başvuru ·{' '}
          {day.decided} karar
        </p>
      </section>
      <section aria-label="Bekleyen onaylar" className={frame}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Rol bazında bekleyen işler</h3>
          <Button
            size="sm"
            aria-pressed={late}
            onClick={() => filter(!late)}
            variant={late ? 'secondary' : 'ghost'}
          >
            Geciken rolleri göster
          </Button>
        </div>
        <div className="mt-1 flex gap-4 text-(--fg-2)">
          {legend('Süresi içinde', 'bg-(--accent)')}
          {legend('Geciken', 'bg-(--pending)')}
        </div>
        {!visible.length && (
          <p className="mt-12 text-center text-(--fg-2)">
            {late ? 'Geciken onay yok.' : 'Bekleyen onay yok.'}
          </p>
        )}
        <ul className="mt-4 max-h-40 space-y-4 overflow-y-auto">
          {visible.map((r) => (
            <li key={r.role}>
              <div className="mb-1.5 flex flex-wrap justify-between gap-1">
                <span className="break-words font-medium">{roleLabel(r.role)}</span>
                <span className="text-(--fg-2)">
                  {r.waiting} iş · {r.late} geciken
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-sm bg-(--border)" aria-hidden="true">
                <span
                  className="bg-(--accent)"
                  style={{ width: ((r.waiting - r.late) * 100) / width + '%' }}
                />
                <span className="bg-(--pending)" style={{ width: (r.late * 100) / width + '%' }} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
