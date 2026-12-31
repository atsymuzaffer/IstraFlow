import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { SEED_ROLES } from '../src/domain/seed.ts'
import type { Persona } from '../src/domain/types.ts'
import { Problem } from './database.ts'

export const lifetime = 8 * 60 * 60 * 1000
export const credentials = z.strictObject({
  login: z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{1,96}$/),
  password: z.string().min(12).max(256),
})
const account = credentials.extend({
  name: z.string().trim().min(1).max(80).refine(name => name !== 'system'),
  role: z.string().refine(role => role === 'Admin' || SEED_ROLES.some(r => r.name === role)),
})

export function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, value) => error ? reject(error) : resolve(value))
  })
}

export async function createUser(db: DatabaseSync, input: unknown) {
  const user = account.safeParse(input)
  if (!user.success) throw new Error('Invalid login, display name, role or password length')
  const { login, name, role, password } = user.data
  const salt = randomBytes(16).toString('hex')
  const hash = await derive(password, salt)
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), login, name, role, salt, hash)
}

export function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function signIn(db: DatabaseSync, input: unknown, external?: ReadonlySet<string>) {
  const parsed = credentials.safeParse(input)
  if (!parsed.success) throw new Problem(401, 'Kullanıcı adı veya parola hatalı.')
  const { login, password } = parsed.data
  const user = db.prepare('SELECT id,salt,hash FROM users WHERE login=?').get(login)
  const hash = await derive(password, String(user?.salt ?? 'missing-account'))
  if (!user || external?.has(String(user.id)) || !timingSafeEqual(hash, user.hash as Uint8Array) ||
    !db.prepare('SELECT 1 FROM users LEFT JOIN staff ON users.id=staff.user_id WHERE id=? AND hash=? AND coalesce(active,1)=1').get(user.id, hash)) {
    throw new Problem(401, 'Kullanıcı adı veya parola hatalı.')
  }
  return issueSession(db,String(user.id),lifetime)
}

export function issueSession(db:DatabaseSync,userId:string,duration:number,prefix=''){
  const token = prefix + randomBytes(32).toString('hex')
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), userId, Date.now() + duration)
  return token
}

export function currentUser(db: DatabaseSync, token: string, allowReset = false): Persona {
  const row = db.prepare(`
    SELECT id,name,role,profile,reset FROM users JOIN sessions ON users.id=sessions.user_id
    LEFT JOIN staff ON staff.user_id=users.id
    WHERE digest=? AND expires>? AND coalesce(active,1)=1
  `).get(digest(token), Date.now())
  if (!row) throw new Problem(401, 'Oturum açın.')
  if (!allowReset && row.reset) throw new Problem(428, 'Yeni parola belirleyin.')
  const { roles, permissions, branch, department } = JSON.parse(String(row.profile ?? '{}'))
  return { roles, permissions, branch, department, id: String(row.id), name: String(row.name), role: String(row.role) }
}
