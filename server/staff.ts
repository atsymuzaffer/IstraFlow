import { randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { permitted, permissions, hasRole, type Directory, type Staff } from '../src/domain/access.ts'
import type { Persona } from '../src/domain/types.ts'
import { credentials, derive } from './auth.ts'
import { Problem, readWorkspace, transaction, writeWorkspace } from './database.ts'

const text = z.string().trim().max(80)
const change = z.object({
  revision: z.int(), id: text.optional(), login: credentials.shape.login, name: text.min(1).refine(n => n !== 'system'),
  branch: text, department: text, title: text, manager: text, active: z.boolean(),
  roles: z.array(text.min(1)).min(1).max(32), permissions: z.array(z.enum(permissions)).max(permissions.length),
  reset: z.boolean(), successor: text.optional(),
})
const roleChange = z.strictObject({ revision: z.int(), role: text.min(1) })

function staff(db: DatabaseSync): Staff[] {
  return db.prepare(`SELECT id,login,name,role,active,profile FROM users LEFT JOIN staff
    ON users.id=staff.user_id ORDER BY name`).all().map(row => ({
      branch: '', department: '', title: '', manager: '', roles: [row.role],
      permissions: row.role === 'Admin' ? [...permissions] : [],
      ...JSON.parse(String(row.profile ?? '{}')), active: row.active !== 0,
      id: row.id, login: row.login, name: row.name, role: row.role,
    }))
}

function authorize(actor: Persona) {
  if (!permitted(actor, 'accounts')) throw new Problem(403, 'Kullanıcı yönetimi yetkiniz yok.')
}

export function directory(db: DatabaseSync, actor: Persona): Directory {
  authorize(actor)
  const { state, revision } = readWorkspace(db)
  const audit = permitted(actor, 'audit') ? auditLog(db) : []
  // Return only aggregate personal assignments. Managing users does not
  // confer access to request titles, form data, IDs or attachments.
  const buckets = new Map<string, Directory['assignments'][number]>()
  for (const execution of state.executions) {
    if (!execution.delegateId || execution.status !== 'running' || execution.returned) continue
    const node = execution.workflowSnapshot.nodes.find(n => n.id === execution.currentNodeId)
    if (node?.type !== 'approval' || node.config.parallel?.length) continue
    const personId = execution.delegateId
    const role = node.config.role
    const key = JSON.stringify([personId, role])
    const bucket = buckets.get(key) ?? { personId, role, count: 0 }
    bucket.count++
    buckets.set(key, bucket)
  }
  return { assignments: [...buckets.values()], staff: staff(db), roles: ['Admin', ...state.roles.map(r => r.name)], revision, audit }
}

export function auditLog(db: DatabaseSync) {
  return db.prepare(`SELECT revision,COALESCE(name,'Sistem') AS name,action,target,at FROM audit LEFT JOIN users ON users.id=audit.actor
    ORDER BY revision DESC LIMIT 200`).all() as unknown as Directory['audit']
}

export async function updateStaff(db: DatabaseSync, current: () => Persona, body: unknown) {
  authorize(current())
  const input = z.union([change, roleChange]).safeParse(body)
  if (!input.success) throw new Problem(400, 'Kullanıcı bilgilerini ve rol seçimini kontrol edin.')
  const data = input.data
  const code = 'roles' in data && (!data.id || data.reset) ? randomBytes(18).toString('base64url') : undefined
  const salt = randomBytes(16).toString('hex')
  const hash = code && await derive(code, salt)
  return transaction(db, () => {
    const actor = current()
    authorize(actor)
    const { state, revision } = readWorkspace(db)
    if (revision !== data.revision) throw new Problem(409, 'Kayıtlar değişti. Listeyi yenileyin.')
    if ('role' in data) {
      if (['Designer','Admin', ...state.roles.map(r => r.name)].some(r => r.toLowerCase() === data.role.toLowerCase()) ||
          data.role in Object.prototype) throw new Problem(422, 'Farklı bir rol adı seçin.')
      state.roles.push({ id: randomUUID(), name: data.role })
      writeWorkspace(db, actor, 'createRole', data.role, revision + 1, state)
      return {}
    }
    const people = staff(db)
    const id = data.id || randomUUID()
    const previous = people.find(u => u.id === id)
    const { name, branch, department, title, login, manager, roles, active } = data
    if (id === actor.id) throw new Problem(422, 'Kendi hesabınızı bu ekrandan değiştiremezsiniz.')
    if ((data.id && !previous) || people.some(u => u.login === login && u.id !== id)) throw new Problem(422, 'Kullanıcı adını kontrol edin.')
    if (roles.some(role => role !== 'Admin' && !state.roles.some(r => r.name === role))) throw new Problem(422, 'Tanımsız rol.')
    const admin = roles.includes('Admin')
    if ((admin || previous?.role === 'Admin') && !permissions.every(p => permitted(actor, p))) {
      throw new Problem(403, 'Admin hesabını yalnızca tam yetkili admin yönetebilir.')
    }
    let parent = manager
    const seen = new Set([id])
    while (parent) {
      const leader = people.find(u => u.id === parent && u.active)
      if (!leader || seen.has(parent)) throw new Problem(422, 'Geçersiz amir veya döngüsel atama.')
      seen.add(parent)
      parent = leader.manager
    }
    if (!active && people.some(u => u.manager === id && u.active)) throw new Problem(422, 'Önce bağlı çalışanların amirini değiştirin.')
    const role = admin ? 'Admin' : roles[0]
    const profile = JSON.stringify({ branch, department, title, manager, roles, permissions: admin ? data.permissions : [] })
    if (previous) {
      db.prepare('UPDATE users SET login=?, name=?, role=? WHERE id=?').run(login, name, role, id)
      if (hash) db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt, hash, id)
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)
    } else if (hash) {
      db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(id, login, name, role, salt, hash)
    }
    db.prepare(`INSERT INTO staff VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
      active=excluded.active, reset=max(reset,excluded.reset), profile=excluded.profile`).run(id,+active,+!!code,profile)
    for (const e of state.executions) {
      if (e.status !== 'running') continue
      const node = e.workflowSnapshot.nodes.find(n => n.id === e.currentNodeId)
      if (node?.type !== 'approval' || !previous || !(node.config.parallel??[]).concat(node.config.role).some(r=>hasRole(previous,r) && !(active && roles.includes(r)))) continue
      const owner = state.requests.find(r => r.id === e.requestId)?.ownerId
      for (const r of node.config.parallel??[]) {
        if (!hasRole(previous,r) || (active && roles.includes(r)) || e.votes?.some(v=>v.role===r)) continue
        if (!people.some(u=>u.id!==owner && u.id!==id && u.active && hasRole(u,r) && !e.votes?.some(v=>v.actor===u.id))) throw new Problem(422,'Önce paralel rol için yedek çalışan tanımlayın.')
      }
      if (!hasRole(previous,node.config.role) || (active && roles.includes(node.config.role)) || e.votes?.some(v=>v.role===node.config.role)) continue
      const eligible = people.filter(u => u.active && u.id !== owner && u.id !== id && !e.votes?.some(v=>v.actor===u.id) && hasRole(u,node.config.role))
      if (!eligible.length) throw new Problem(422, 'Bekleyen iş için önce aynı rolde başka bir çalışan tanımlayın.')
      if (e.delegateId !== id) continue
      const recipient = eligible.find(u => u.id === data.successor)
      if (data.successor && !recipient) throw new Problem(422, 'Devir için aynı rolde bir çalışan seçin.')
      e.delegateId = recipient?.id
      state.historyEvents.push({ id: randomUUID(), type: 'delegated', actor: actor.name, actorId: actor.id,
        executionId: e.id, seq: 1 + state.historyEvents.filter(h => h.executionId === e.id).length,
        at: new Date().toISOString(), nodeId: node.id, data: { recipient: recipient?.name ?? node.config.role } })
    }
    writeWorkspace(db, actor, !previous ? 'createUser' : !active ? 'disableUser' : code ? 'resetPassword' : 'updateUser', login, revision+1, state)
    return { code }
  })
}

export async function activate(db: DatabaseSync, current: () => Persona, body: unknown) {
  const actor = current()
  const password = credentials.shape.password.safeParse((body as {password?:unknown})?.password)
  if (!password.success) throw new Problem(400, '12 ile 256 karakter arasında bir parola belirleyin.')
  const existing = db.prepare('SELECT salt,hash FROM users WHERE id=?').get(actor.id)!
  const check = await derive(password.data, String(existing.salt))
  if (check.equals(existing.hash as Uint8Array)) throw new Problem(422, 'Geçici koddan farklı bir parola seçin.')
  const salt = randomBytes(16).toString('hex')
  const hash = await derive(password.data, salt)
  transaction(db, () => {
    if (current().id !== actor.id || !db.prepare('UPDATE staff SET reset=0 WHERE user_id=? AND reset=1').run(actor.id).changes) {
      throw new Problem(403, 'Parola yenileme süresi doldu.')
    }
    db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt, hash, actor.id)
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(actor.id)
  })
}
