import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { permitted } from '../src/domain/access.ts'
import type { Persona, AppState } from '../src/domain/types.ts'
import { Problem, transaction, readWorkspace, writeWorkspace } from './database.ts'

const plan = z.union([
  z.strictObject({ revision: z.int(), cancel: z.uuidv4() }),
  z.strictObject({
    revision: z.int(),
    person: z.string(),
    substitute: z.string(),
    starts: z.int(),
    ends: z.int(),
  }),
])
function roster(db: DatabaseSync) {
  const users = db
    .prepare(
      `SELECT u.id,u.name,u.role,s.profile FROM users u LEFT JOIN staff s ON u.id=s.user_id
 WHERE coalesce(s.active,1)=1 AND coalesce(s.reset,0)=0`,
    )
    .all()
  return new Map(
    users.map((u) => [
      String(u.id),
      {
        name: String(u.name),
        roles: new Set<string>([String(u.role), ...(JSON.parse(String(u.profile ?? '{}')).roles ?? [])]),
      },
    ]),
  )
}
export function leaveList(db: DatabaseSync, actor: Persona) {
  if (!permitted(actor, 'accounts')) throw new Problem(403, 'Hesap yönetimi yetkisi gerekli.')
  return db
    .prepare(
      'SELECT id,person,substitute,starts,ends,cancelled FROM leave_plans ORDER BY ends DESC LIMIT 200',
    )
    .all()
}
export function changeLeave(db: DatabaseSync, actor: Persona, body: unknown) {
  if (!permitted(actor, 'accounts')) throw new Problem(403, 'Hesap yönetimi yetkisi gerekli.')
  const parsed = plan.safeParse(body)
  if (!parsed.success) throw new Problem(400, 'İzin bilgilerini kontrol edin.')
  const c = parsed.data
  return transaction(db, () => {
    const { state, revision } = readWorkspace(db)
    if (revision !== c.revision) throw new Problem(409, 'Çalışan kayıtları değişti. Listeyi yenileyin.')
    if ('cancel' in c) {
      if (
        !db
          .prepare('UPDATE leave_plans SET cancelled=1 WHERE id=? AND cancelled=0 AND ends>?')
          .run(c.cancel, Date.now()).changes
      )
        throw new Problem(422, 'Etkin plan bulunamadı.')
      writeWorkspace(db, actor, 'cancelLeave', c.cancel, revision + 1, state)
    } else {
      const { person, substitute, starts, ends } = c
      const staff = roster(db)
      const source = staff.get(person),
        target = staff.get(substitute)
      if (
        !source ||
        !target ||
        person === substitute ||
        !Array.from(source.roles).some((r) => r !== 'Admin' && r !== 'Requester' && target.roles.has(r))
      )
        throw new Problem(422, 'Ortak onay rolü olan iki farklı etkin çalışan seçin.')
      if (
        ends <= Date.now() ||
        starts >= ends ||
        ends - starts > 366 * 86400000 ||
        !Number.isFinite(new Date(ends).getTime())
      )
        throw new Problem(422, 'En çok 366 günlük geçerli bir dönem seçin.')
      if (
        db
          .prepare(
            `SELECT 1 FROM leave_plans WHERE cancelled=0 AND starts<? AND ends>? AND
     (person IN (?,?) OR substitute=?)`,
          )
          .get(ends, starts, person, substitute, person)
      )
        throw new Problem(422, 'İzin veya vekâlet dönemleri çakışıyor.')
      const id = randomUUID()
      db.prepare('INSERT INTO leave_plans VALUES (?,?,?,?,?,0)').run(id, person, substitute, starts, ends)
      writeWorkspace(db, actor, 'planLeave', person + ' / ' + substitute, revision + 1, state)
    }
    return leaveList(db, actor)
  })
}

export function syncCoverage(db: DatabaseSync, state: AppState, now = Date.now()) {
  const active = db
    .prepare('SELECT * FROM leave_plans WHERE starts<=? AND ends>? AND cancelled=0')
    .all(now, now)
  if (!active.length && !state.executions.some((e) => e.coverage)) return false
  const plans = new Map(active.map((r) => [String(r.person), r]))
  const staff = roster(db)
  let changed = false
  for (const e of state.executions) {
    if (!e.delegateId && !e.coverage) continue
    const n = e.workflowSnapshot.nodes.find((x) => x.id === e.currentNodeId)
    if (
      e.coverage &&
      (e.currentNodeId !== e.coverage.node ||
        e.delegateId !== e.coverage.recipient ||
        e.returned ||
        e.status !== 'running')
    ) {
      delete e.coverage
      changed = true
    }
    if (
      n?.type !== 'approval' ||
      e.status !== 'running' ||
      e.returned ||
      n.config.parallel?.length ||
      !e.delegateId
    )
      continue
    const person = e.coverage?.person ?? e.delegateId
    const p = plans.get(person)
    if (!p && !e.coverage) continue
    const owner = state.requests.find((r) => r.id === e.requestId)?.ownerId
    const eligible = (id: string) => id !== owner && staff.get(id)?.roles.has(n.config.role)
    const substitute = String(p?.substitute)
    const use = !!p && eligible(person) && eligible(substitute)
    const next = use ? substitute : eligible(person) ? person : undefined
    if (next === e.delegateId && e.coverage?.plan === (use ? p?.id : undefined)) continue
    e.delegateId = next
    e.coverage =
      use && p
        ? { node: n.id, plan: String(p.id), recipient: substitute, person, ends: Number(p.ends) }
        : undefined
    state.historyEvents.push({
      id: randomUUID(),
      executionId: e.id,
      nodeId: n.id,
      actor: 'system',
      at: new Date(now).toISOString(),
      type: 'delegated',
      seq: 1 + state.historyEvents.filter((h) => h.executionId === e.id).length,
      data: {
        recipient: next ? staff.get(next)?.name : n.config.role,
        recipientId: next,
        comment: use ? 'İzin vekâleti başladı.' : 'İzin vekâleti sona erdi.',
      },
    })
    changed = true
  }
  return changed
}

export function tickCoverage(db: DatabaseSync, now = Date.now()) {
  if (!db.prepare('SELECT 1 FROM leave_plans WHERE cancelled=0 LIMIT 1').get()) return
  transaction(db, () => {
    const { state, revision } = readWorkspace(db)
    if (syncCoverage(db, state, now)) writeWorkspace(db, null, 'leaveCoverage', '', revision + 1, state, now)
  })
}
