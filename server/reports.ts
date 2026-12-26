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
  const writes = db
    .prepare(
      "SELECT request_id AS request,node,status,started FROM writes WHERE status IN ('pending','check') ORDER BY started DESC LIMIT 100",
    )
    .all()
  return { groups, writes: permitted(actor, 'write') ? writes : [] }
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
