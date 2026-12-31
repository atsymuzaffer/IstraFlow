import { privateCapture } from '../src/domain/capture.ts'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { canStartProcess } from '../src/domain/access.ts'
import { formFieldsOf } from '../src/domain/engine.ts'
import { canEdit } from '../src/domain/formAccess.ts'
import type { Persona, Workflow } from '../src/domain/types.ts'
import { digest } from './auth.ts'
import { Problem, readWorkspace } from './database.ts'
import { owner } from './processes.ts'

const address = z.email().max(254).toLowerCase()
const message = z.strictObject({
  to: address,
  from: address,
  messageId: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^[!-~]+$/),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\r\n\0]+$/),
  text: z
    .string()
    .max(8000)
    .refine((s) => !s.includes('\0')),
})

export function mailbox() {
  const {
    ISTRA_INBOX_ADDRESS: to,
    ISTRA_INBOX_USER: user,
    ISTRA_INBOX_WORKFLOW: workflow,
    ISTRA_INBOX_TOKEN: token,
  } = process.env
  if (!to && !user && !workflow && !token) return
  const config = z
    .object({
      to: address,
      user: z.uuid(),
      workflow: z.string().trim().min(1),
      token: z.string().regex(/^[!-~]{32,256}$/),
    })
    .safeParse({ to, user, workflow, token })
  if (!config.success) throw Error('Invalid ISTRA_INBOX configuration')
  return config.data
}

function eligible(actor: Persona, w: Workflow) {
  if (!canStartProcess(actor, w)) return false
  const fields = formFieldsOf(w)
  return ['subject', 'description'].every((key) =>
    fields.some(
      (f) =>
        f.key === key &&
        f.type === (key === 'subject' ? 'text' : 'textarea') &&
        !privateCapture(f) &&
        !f.fill &&
        !f.computed &&
        canEdit(f, actor),
    ),
  )
}

export function receive(
  db: DatabaseSync,
  config: ReturnType<typeof mailbox>,
  auth: string | undefined,
  input: unknown,
) {
  if (!config) throw new Problem(404, 'Posta alımı kapalı.')
  if (!timingSafeEqual(Buffer.from(digest(auth ?? '')), Buffer.from(digest('Bearer ' + config.token))))
    throw new Problem(401, 'Posta bağlantısı doğrulanamadı.')
  const parsed = message.safeParse(input)
  if (!parsed.success || parsed.data.to !== config.to)
    throw new Problem(422, 'Alıcı veya ileti biçimi geçersiz.')
  const { from, subject, text, messageId, to } = parsed.data
  const key = digest(JSON.stringify([to, messageId]))
  if (db.prepare('SELECT 1 FROM incoming_mail WHERE message_key=?').get(key)) return
  const actor = owner(db, { ownerId: config.user })
  const workflow = readWorkspace(db).state.workflows.find((w) => w.id === config.workflow)
  if (!workflow || !eligible(actor, workflow))
    throw new Problem(422, 'Posta süreci veya alan yetkileri uygun değil.')
  db.prepare(
    `INSERT INTO incoming_mail(id,message_key,user_id,workflow,sender,subject,body,received)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(message_key) DO NOTHING`,
  ).run(randomUUID(), key, actor.id, workflow.id, from, subject, text, Date.now())
}

export function pendingMail(db: DatabaseSync, actor: Persona, id?: string) {
  if (!id && !db.prepare('SELECT 1 FROM incoming_mail WHERE user_id=? AND closed IS NULL').get(actor.id))
    return []
  const workflows = readWorkspace(db)
    .state.workflows.filter((w) => eligible(actor, w))
    .map((w) => w.id)
  const rows = db
    .prepare(
      `SELECT id,workflow,sender,subject,received,CASE WHEN ? IS NOT NULL THEN body END AS body
    FROM incoming_mail WHERE user_id=? AND closed IS NULL AND workflow IN (SELECT value FROM json_each(?))
    AND (? IS NULL OR id=?) ORDER BY received,id LIMIT 50`,
    )
    .all(id ?? null, actor.id, JSON.stringify(workflows), id ?? null, id ?? null)
  if (!id) return rows
  if (!rows.length) throw new Problem(404, 'E-posta taslağı bulunamadı.')
  return rows
}

export function closeMail(db: DatabaseSync, actor: Persona, id: string, requestId?: string) {
  const result = db
    .prepare(
      `UPDATE incoming_mail SET closed=?,request_id=?,sender='',subject='',body=''
    WHERE id=? AND user_id=? AND closed IS NULL`,
    )
    .run(Date.now(), requestId ?? null, id, actor.id)
  if (!result.changes) throw new Problem(409, 'Bu e-posta taslağı artık açık değil.')
}
