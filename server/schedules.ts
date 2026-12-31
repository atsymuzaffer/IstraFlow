import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { canStartProcess } from '../src/domain/access.ts'
import type { Persona } from '../src/domain/types.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'
import { formOptions } from './lookup.ts'
import { dispatch, validateScheduled } from './commands.ts'
import { owner, driveProcesses } from './processes.ts'
import { findWorkflow } from './workflows.ts'

const schedule = z.strictObject({
  workflowId: z.string().min(1),
  formData: z.record(z.string(), z.union([z.number(), z.string()])),
  due: z.int(),
  days: z.union([z.literal(0), z.literal(1), z.literal(7)]),
  id: z.uuidv4(),
})
const day = 86400000

export function mySchedules(db: DatabaseSync, actor: Persona) {
  const { state } = readWorkspace(db)
  return db
    .prepare(
      `SELECT id,workflow,status,due,interval_days AS days,last_request AS lastRequest FROM schedules WHERE user_id=? ORDER BY status='active' DESC,due DESC LIMIT 100`,
    )
    .all(actor.id)
    .map((row) => {
      const w = state.workflows.find((x) => x.id === row.workflow)
      return {
        id: String(row.id),
        due: Number(row.due),
        days: Number(row.days),
        status: String(row.status),
        lastRequest: row.lastRequest ? String(row.lastRequest) : undefined,
        name: w && canStartProcess(actor, w) ? w.name + ' / v' + (w.version ?? 1) : 'Kullanılamayan sürüm',
      }
    })
}

export async function changeSchedule(db: DatabaseSync, current: () => Persona, body: unknown) {
  const actor = current()
  const cancel = z.strictObject({ cancel: z.uuidv4() }).safeParse(body)
  if (cancel.success)
    return transaction(db, () => {
      if (
        !db
          .prepare(
            "UPDATE schedules SET status='cancelled', payload='{}' WHERE user_id=? AND id=? AND status='active'",
          )
          .run(actor.id, cancel.data.cancel).changes
      )
        throw new Problem(409, 'Bu plan artık etkin değil.')
      const { state, revision } = readWorkspace(db)
      writeWorkspace(db, actor, 'cancelSchedule', cancel.data.cancel, revision + 1, state)
    })
  const input = schedule.safeParse(body)
  if (!input.success) throw new Problem(400, 'Plan bilgilerini kontrol edin.')
  const { id, workflowId, formData, due, days } = input.data
  const { state, revision } = readWorkspace(db)
  const w = findWorkflow(state, workflowId)
  if (!canStartProcess(actor, w)) throw new Problem(403, 'Başlatma yetkiniz yok.')
  if (due <= Date.now() || due > Date.now() + day * 730)
    throw new Problem(422, 'Önümüzdeki iki yıl içinde bir tarih seçin.')
  const options = await formOptions(db, actor, w, formData)
  transaction(db, () => {
    const live = readWorkspace(db)
    if (revision !== live.revision || JSON.stringify(current()) !== JSON.stringify(actor))
      throw new Problem(409, 'Bilgiler değişti. Tekrar deneyin.')
    if (
      Number(
        db.prepare("SELECT count(*) AS n FROM schedules WHERE user_id=? AND status='active'").get(actor.id)
          ?.n,
      ) >= 50
    )
      throw new Problem(422, 'En fazla 50 etkin plan oluşturabilirsiniz.')
    validateScheduled(db, state, actor, workflowId, formData, options)
    if (
      !db
        .prepare("INSERT OR IGNORE INTO schedules VALUES (?,?,?,?,?,?,?,'active',NULL)")
        .run(id, actor.id, workflowId, JSON.stringify(formData), due, days, randomUUID()).changes
    )
      throw new Problem(409, 'Bu plan zaten kaydedildi.')
    writeWorkspace(db, actor, 'schedule', id, revision + 1, live.state)
  })
}

export async function tickSchedules(db: DatabaseSync, now: number) {
  const rows = db
    .prepare("SELECT * FROM schedules WHERE status='active' AND due<=? ORDER BY due LIMIT 20")
    .all(now)
  for (const r of rows) {
    const workflowId = String(r.workflow)
    const actorId = String(r.user_id)
    const formData = JSON.parse(String(r.payload))
    const days = Number(r.interval_days)
    const due = Number(r.due)
    // Collapse missed occurrences to one run and retain the original UTC cadence.
    const next = days ? due + (Math.floor((now - due) / (day * days)) + 1) * day * days : due
    const { state, revision } = readWorkspace(db)
    let job
    try {
      const actor = owner(db, { ownerId: actorId })
      const w = findWorkflow(state, workflowId)
      if (!canStartProcess(actor, w)) throw new Problem(403, 'Plan geçersiz.')
      const options = await formOptions(db, actor, w, formData)
      // A scheduled occurrence cannot reuse options from a former branch,
      // role or account profile if the owner changed during the lookup.
      if (JSON.stringify(owner(db, { ownerId: actorId })) !== JSON.stringify(actor)) continue
      const result = dispatch(
        db,
        actor,
        {
          userId: actor.id,
          revision,
          command: { action: 'submitRequest', submissionId: r.occurrence, workflowId, formData },
        },
        options,
        (requestId) => {
          const updated = db
            .prepare(
              `UPDATE schedules SET status=?, due=?, occurrence=?,last_request=?,payload=? WHERE id=? AND occurrence=? AND status='active'`,
            )
            .run(
              days ? 'active' : 'done',
              next,
              randomUUID(),
              requestId,
              days ? r.payload : '{}',
              r.id,
              r.occurrence,
            )
          if (!updated.changes) throw new Problem(409, 'Plan değişti.')
        },
      )
      job = result.drive
    } catch (e) {
      if (e instanceof Problem && e.status === 409) continue
      transaction(db, () => {
        if (
          !db
            .prepare(
              "UPDATE schedules SET status='failed',payload='{}' WHERE id=? AND occurrence=? AND status='active'",
            )
            .run(r.id, r.occurrence).changes
        )
          return
        const live = readWorkspace(db)
        writeWorkspace(db, null, 'scheduleFailed', String(r.id), live.revision + 1, live.state)
      })
    }
    if (job) await driveProcesses(db, null, job.id)
  }
}
