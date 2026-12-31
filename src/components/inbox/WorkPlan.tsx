import { useState, type ReactNode } from 'react'
import { CalendarDays, Columns3, List, GripVertical, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../ui/Button'
import { english } from '../../lib/i18n'
import { planWork, canDrop, dayKey, monthDays, type Lane, type PlannedWork } from '../../lib/workPlan'

const modes = { list: List, board: Columns3, calendar: CalendarDays }
const names = english
  ? { list: 'List', board: 'Kanban', calendar: 'Calendar' }
  : { list: 'Liste', board: 'Kanban', calendar: 'Takvim' }
export type PlanMode = keyof typeof modes
export function PlanSwitch({ mode, change }: { mode: PlanMode; change: (mode: PlanMode) => void }) {
  return (
    <div role="group" aria-label={english ? 'Task view' : 'İş görünümü'} className="flex flex-wrap gap-1">
      {(Object.keys(modes) as PlanMode[]).map((k) => {
        const Icon = modes[k]
        return (
          <Button
            size="sm"
            key={k}
            variant={mode === k ? 'primary' : 'ghost'}
            aria-pressed={mode === k}
            onClick={() => change(k)}
          >
            <Icon size={14} />
            {names[k]}
          </Button>
        )
      })}
    </div>
  )
}
const labels = english
  ? { shared: 'Shared', mine: 'Assigned to me', late: 'Overdue', returned: 'Corrections' }
  : { shared: 'Ortak', mine: 'Bana atanan', late: 'Geciken', returned: 'Düzeltme bekleyen' }
const locale = english ? 'en-GB' : 'tr-TR'
const longDate = (day: Date) => day.toLocaleDateString(locale, { dateStyle: 'long' })
type Props<T> = {
  items: T[]
  render: (item: T) => ReactNode
  now: number
  busy: boolean
  claim: (id: string) => void
  mode: PlanMode
}
export function WorkPlan<T extends PlannedWork>({ items, render, now, busy, claim, mode }: Props<T>) {
  const [drag, hold] = useState('')
  const today = new Date(now)
  const [selected, select] = useState(
    () => items.find((t) => t.due && !t.late)?.due ?? items.find((t) => t.due)?.due ?? today,
  )
  const { lanes, days } = planWork(items)
  const dragging = drag && items.find((t) => t.request.id === drag)
  if (mode === 'board')
    return (
      <section aria-label="Kanban" className="space-y-3">
        <p className="text-xs text-(--fg-2)">
          {english
            ? 'Drag a shared task to Assigned to me or use Claim. Decisions require opening the task.'
            : 'Ortak işi Bana atanan sütununa sürükleyin veya Üstlen düğmesini kullanın. Karar vermek için işi açın.'}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(Object.keys(labels) as Lane[]).map((lane) => {
            const allowed = dragging && !busy && canDrop(dragging, lane)
            return (
              <section
                key={lane}
                aria-label={labels[lane]}
                className={
                  'min-w-0 rounded-lg border p-3 space-y-3 ' +
                  (allowed ? 'border-(--accent) bg-(--surface)' : 'border-(--border) bg-(--bg)')
                }
                onDragOver={(e) => {
                  if (allowed) {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (allowed) claim(drag)
                  hold('')
                }}
              >
                <h4 className="flex justify-between text-xs font-semibold">
                  {labels[lane]}
                  <span className="tabular-nums">{lanes[lane].length}</span>
                </h4>
                {!lanes[lane].length && (
                  <p className="py-3 text-center text-xs text-(--fg-2)">
                    {allowed
                      ? english
                        ? 'Drop to claim'
                        : 'Üstlenmek için bırakın'
                      : english
                        ? 'No tasks'
                        : 'İş yok'}
                  </p>
                )}
                {lanes[lane].map((item) => (
                  <div key={item.request.id} className="relative">
                    {canDrop(item, 'mine') && (
                      <span
                        title={english ? 'Drag to claim' : 'Üstlenmek için sürükle'}
                        draggable={!busy}
                        className="block cursor-grab py-1 text-(--fg-2)"
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', 'IstraFlow')
                          hold(item.request.id)
                        }}
                        onDragEnd={() => hold('')}
                      >
                        <GripVertical size={16} />
                      </span>
                    )}
                    {render(item)}
                  </div>
                ))}
              </section>
            )
          })}
        </div>
      </section>
    )
  const month = monthDays(selected)
  const chosen = days.get(dayKey(selected)) ?? []
  const count = month.reduce((n, date) => n + (days.get(dayKey(date))?.length ?? 0), 0)
  const weekdays = english
    ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
    : ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pa']
  const jump = (offset: number) => {
    const next = monthDays(selected, offset)
    select(next.find((day) => days.has(dayKey(day))) ?? next[0])
  }
  return (
    <section aria-label={names.calendar} className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center gap-1">
          <h4 className="mr-auto text-sm font-semibold">
            {selected.toLocaleDateString(locale, { month: 'long', year: 'numeric' })} ({count})
          </h4>
          <Button size="sm" aria-label={english ? 'Previous month' : 'Önceki ay'} onClick={() => jump(-1)}>
            <ChevronLeft size={14} />
          </Button>
          <Button size="sm" onClick={() => select(today)}>
            {english ? 'Today' : 'Bugüne git'}
          </Button>
          <Button size="sm" aria-label={english ? 'Next month' : 'Sonraki ay'} onClick={() => jump(1)}>
            <ChevronRight size={14} />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {weekdays.map((d) => (
            <span key={d} className="py-1 text-(--fg-2)">
              {d}
            </span>
          ))}
          {month.map((day, i) => {
            const key = dayKey(day),
              total = days.get(key)?.length ?? 0
            return (
              <button
                key={key}
                type="button"
                style={i ? undefined : { gridColumnStart: ((day.getDay() + 6) % 7) + 1 }}
                aria-current={key === dayKey(today) ? 'date' : undefined}
                aria-pressed={key === dayKey(selected)}
                aria-label={longDate(day) + ', ' + total + (english ? ' tasks' : ' iş')}
                onClick={() => select(day)}
                className="flex flex-col items-center gap-1 rounded-md border border-(--border) py-2 tabular-nums hover:border-(--accent) aria-[current=date]:border-(--accent) aria-pressed:bg-(--accent) aria-pressed:text-(--bg)"
              >
                {day.getDate()}
                <b className="h-4">{total || ''}</b>
              </button>
            )
          })}
        </div>
        <label className="block text-xs text-(--fg-2)">
          {english ? 'Go to deadline' : 'Son tarihe git'}
          <select
            className="block w-full rounded-md border border-(--border) bg-(--surface) p-2 text-(--fg-1)"
            value={chosen.length ? dayKey(selected) : ''}
            onChange={(e) => {
              const day = days.get(e.target.value)?.[0].due
              if (day) select(day)
            }}
          >
            <option value="" disabled>
              {english ? 'Select a day' : 'İş olan günü seçin'}
            </option>
            {Array.from(days, ([key, rows]) => (
              <option key={key} value={key}>
                {longDate(rows[0].due!)} ({rows.length})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="space-y-3 min-w-0">
        <h4 className="text-sm font-semibold" aria-live="polite">
          {longDate(selected)} ({chosen.length})
        </h4>
        {chosen.length ? (
          chosen.map(render)
        ) : (
          <p className="text-xs text-(--fg-2)">
            {english ? 'No tasks due on this day.' : 'Bu gün sona eren iş yok.'}
          </p>
        )}
        {lanes.returned.length > 0 && (
          <>
            <h4 className="text-sm font-semibold">
              {labels.returned} ({lanes.returned.length})
            </h4>
            {lanes.returned.map(render)}
          </>
        )}
      </div>
    </section>
  )
}
