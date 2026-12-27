import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createTransport } from 'nodemailer'
import { z } from 'zod'
import { setImmediate } from 'node:timers/promises'
import { visibleState } from './commands.ts'
import { transaction, readWorkspace } from './database.ts'
import { recentNotices } from './notifications.ts'

const address = z.email().max(254)
const settings = z.strictObject({
  host: z.string().trim().min(1).max(253),
  port: z.int().min(1).max(65535).default(465),
  username: z.string().trim().min(1),
  from: address,
  portal: z.url({ protocol: /^https$/ }).refine((value) => {
    const url = new URL(value)
    return !url.username && !url.password && !url.search && !url.hash
  }),
  since: z.iso.datetime({ offset: true }),
  recipients: z
    .array(z.strictObject({ userId: z.string().min(1).max(128), email: address }))
    .min(1)
    .max(500)
    .refine((items) => new Set(items.map((i) => i.userId)).size === items.length),
})
type Schedule = Pick<z.infer<typeof settings>, 'since' | 'recipients' | 'portal'>
type Envelope = { to: string; subject: string; text: string }

// Record the claim before network I/O. A timeout after DATA is ambiguous.
// Keep it for review instead of risking duplicate deliveries on the next tick.
function claim(
  db: DatabaseSync,
  userId: string,
  since: number,
  snapshot: () => ReturnType<typeof readWorkspace>['state'],
) {
  return transaction(db, () => {
    const row = db
      .prepare(
        `SELECT u.id,u.role,u.name,s.profile FROM users u LEFT JOIN staff s ON u.id=s.user_id
      WHERE u.id=? AND coalesce(s.active,1)=1 AND coalesce(s.reset,0)=0`,
      )
      .get(userId)
    if (!row) return
    const { roles } = JSON.parse(String(row.profile ?? '{}'))
    const actor = { id: userId, role: String(row.role), name: String(row.name), roles }
    const { items } = recentNotices(db, actor, visibleState(snapshot(), actor))
    const batch = randomUUID()
    const at = new Date().toISOString()
    const save = db.prepare("INSERT OR IGNORE INTO mail_deliveries VALUES (?,?,?,?,'sending')")
    const fresh = items.filter(
      (n) => !n.read && Date.parse(n.at) >= since && save.run(userId, n.id, batch, at).changes === 1,
    )
    if (!fresh.length) return
    const count = (kind: string) => fresh.filter((n) => n.kind === kind).length
    return {
      batch,
      summary: [
        'Yeni görev: ' + count('assigned'),
        'Süresi yaklaşan: ' + count('soon'),
        'Geciken: ' + count('late'),
        'Talep güncellemesi: ' + count('update'),
      ].join('\n'),
    }
  })
}

export async function deliverMail(
  db: DatabaseSync,
  schedule: Schedule,
  send: (message: Envelope) => Promise<void>,
) {
  let accepted = 0,
    check = 0
  // Retain one decoded snapshot per revision. Recheck both the account and
  // revision under the claim lock, including after a slow SMTP operation.
  let cached: ReturnType<typeof readWorkspace> | undefined
  const revision = db.prepare('SELECT revision FROM workspace WHERE id=1')
  function snapshot() {
    if (!cached || revision.get()?.revision !== cached.revision) cached = readWorkspace(db)
    return cached.state
  }
  for (const { userId, email } of schedule.recipients) {
    await setImmediate()
    const job = claim(db, userId, Date.parse(schedule.since), snapshot)
    if (!job) continue
    let status = 'accepted'
    try {
      await send({
        to: email,
        subject: 'IstraFlow · İş merkezinizde yeni bildirimler var',
        text: job.summary + '\n\nAyrıntılar için iş merkezinize giriş yapın.\n' + schedule.portal,
      })
      accepted++
    } catch {
      status = 'check'
      check++
    }
    db.prepare('UPDATE mail_deliveries SET status=? WHERE batch=?').run(status, job.batch)
  }
  return { accepted, check }
}

export function startMail(db: DatabaseSync) {
  const path = process.env.ISTRA_MAIL_CONFIG
  if (!path) return
  const pass = process.env.ISTRA_SMTP_PASSWORD
  let config: z.infer<typeof settings>
  try {
    if (!pass) throw new Error()
    config = settings.parse(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    throw new Error('Invalid mail configuration. Check ISTRA_MAIL_CONFIG and ISTRA_SMTP_PASSWORD.')
  }
  const transport = createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: true,
    auth: { user: config.username, pass },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  let running = false
  async function poll() {
    if (running) return
    running = true
    try {
      const { check } = await deliverMail(db, config, async (message) => {
        const result = await transport.sendMail({ ...message, from: config.from })
        if (result.accepted.length !== 1) throw new Error()
      })
      if (check) console.error('Some mail batches need review. Inspect mail_deliveries.')
    } catch {
      console.error('Mail check failed. Inspect the workspace and delivery journal.')
    } finally {
      running = false
    }
  }
  void poll()
  setInterval(poll, 60000).unref()
}
