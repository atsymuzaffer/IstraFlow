import { performanceSummary } from './performance.ts'
import { unresolvedWrites } from './writeReviews.ts'
import type { DatabaseSync } from 'node:sqlite'
import { permitted } from '../src/domain/access.ts'
import type { Persona } from '../src/domain/types.ts'
import { listPendingApprovals, overdue } from '../src/domain/engine.ts'
import { readWorkspace, Problem } from './database.ts'

export function report(db: DatabaseSync, actor: Persona) {
  if (!permitted(actor, 'reports')) throw new Problem(403, 'Rapor yetkiniz yok.')
  const { state } = readWorkspace(db)
  const pending = listPendingApprovals(state)
  const now = Date.now()
  const groups = state.workflows
    .filter((w) => w.lifecycle !== 'draft')
    .map((w) => {
      const executions = state.executions.filter((e) => e.workflowId === w.id)
      const finished = executions.filter((e) => ['approved', 'rejected'].includes(e.status))
      const tasks = pending.filter((p) => p.workflowId === w.id)
      const count = (status: string) => executions.filter((e) => e.status === status).length
      return {
        name: w.name,
        version: w.version ?? 1,
        total: executions.length,
        open: count('running'),
        approved: count('approved'),
        rejected: count('rejected'),
        failed: count('failed'),
        cancelled: count('cancelled'),
        late: tasks.filter((p) => overdue(p.parkedAt, now, p.deadline)).length,
        averageMinutes: finished.length
          ? Math.round(
              finished.reduce((sum, e) => sum + Date.parse(e.updatedAt) - Date.parse(e.createdAt), 0) /
                finished.length /
                60000,
            )
          : null,
      }
    })
  let mail
  if (permitted(actor, 'accounts')) {
    const row = db
      .prepare(
        `SELECT count(DISTINCT CASE WHEN status='accepted' THEN batch END) AS accepted,
      count(DISTINCT CASE WHEN status='check' THEN batch END) AS review,
      count(DISTINCT CASE WHEN status='sending' THEN batch END) AS sending
      FROM mail_deliveries`,
      )
      .get()!
    mail = { accepted: Number(row.accepted), review: Number(row.review), sending: Number(row.sending) }
  }
  const writes = permitted(actor, 'write') ? unresolvedWrites(db, state) : []
  return {
    groups,
    mail,
    performance: performanceSummary(state.executions, pending, now),
    writes: writes.slice(0, 100),
    openWrites: writes.length,
  }
}

export function csvReport(db: DatabaseSync, actor: Persona) {
  if (!permitted(actor, 'export')) throw new Problem(403, 'Dışa aktarma yetkiniz yok.')
  const { groups } = report(db, actor)
  const header = 'Süreç;Sürüm;Toplam;Açık;Onay;Ret;Hata;İptal;Geciken adımlar;Ortalama dakika'
  const lines = groups.map((g) =>
    Object.values(g)
      .map((v) => {
        const text = String(v ?? '').replaceAll('"', '""')
        return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : '') + text + '"'
      })
      .join(';'),
  )
  return '\uFEFF' + [header, ...lines].join('\r\n')
}
