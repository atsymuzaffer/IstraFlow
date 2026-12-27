import { overdue, type PendingApproval } from '../src/domain/engine.ts'
import type { Execution } from '../src/domain/types.ts'

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function performanceSummary(executions: Execution[], pending: PendingApproval[], now: number) {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: calendar.format(now - (6 - i) * 86400000),
    started: 0,
    decided: 0,
  }))
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const execution of executions) {
    const start = byDate.get(calendar.format(Date.parse(execution.createdAt)))
    if (start) start.started++
    if (execution.status === 'approved' || execution.status === 'rejected') {
      const end = byDate.get(calendar.format(Date.parse(execution.updatedAt)))
      if (end) end.decided++
    }
  }
  const loads = new Map<string, { role: string; waiting: number; late: number }>()
  for (const p of pending) {
    const g = loads.get(p.role) ?? { role: p.role, waiting: 0, late: 0 }
    g.waiting++
    if (overdue(p.parkedAt, now, p.deadline)) g.late++
    loads.set(p.role, g)
  }
  const roles = [...loads.values()].sort(
    (a, b) => b.late - a.late || b.waiting - a.waiting || a.role.localeCompare(b.role, 'tr'),
  )
  return { days, roles }
}
