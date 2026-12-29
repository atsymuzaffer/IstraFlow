import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Automation } from '../src/domain/automation.ts'
import type { Execution, Request } from '../src/domain/types.ts'
import { Problem } from './database.ts'

type Step = Extract<Automation, { kind: 'http' }>
const definitions = z
  .array(
    z.strictObject({
      id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
      url: z
        .string()
        .url()
        .refine((s) => {
          const u = new URL(s)
          return u.protocol === 'https:' && !u.username && !u.password && !u.hash
        }),
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      webhook: z.boolean().default(false),
      bearerVariable: z
        .string()
        .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/)
        .optional(),
      fields: z.array(z.string().min(1)).max(40),
    }),
  )
  .max(100)

function endpoints() {
  const path = process.env.ISTRA_HTTP_CONFIG
  if (!path) return []
  try {
    const entries = definitions.parse(JSON.parse(readFileSync(path, 'utf8')))
    if (
      new Set(entries.map((e) => e.id)).size !== entries.length ||
      entries.some((e) => e.webhook && e.method !== 'POST')
    )
      throw Error()
    return entries
  } catch {
    throw new Problem(422, 'HTTP hedef dosyasını kontrol edin.')
  }
}
export function publicEndpoints() {
  return endpoints().map(({ id, method, webhook, fields }) => ({ id, method, webhook, fields }))
}
export function checkEndpoint(c: Step) {
  const config = endpoints().find((e) => e.id === c.endpoint)
  if (
    !config ||
    c.fields.some((key) => !config.fields.includes(key)) ||
    (config.bearerVariable && !process.env[config.bearerVariable])
  )
    throw new Problem(422, 'HTTP hedefi, izinli alanlar veya sunucu kimlik bilgileri eksik.')
  return config
}

// Only a single worker owns an entry. A crash after sending cannot prove
// non-delivery, so never repeat a call with an uncertain outcome.
export async function deliver(
  db: DatabaseSync,
  execution: Execution,
  request: Request,
  entry: string,
  c: Step,
) {
  const claim = db
    .prepare("INSERT OR IGNORE INTO deliveries VALUES(?,?,?,?,'sending',NULL)")
    .run(entry, execution.id, execution.currentNodeId, Date.now())
  if (!claim.changes) {
    const prior = db.prepare('SELECT * FROM deliveries WHERE entry=?').get(entry)!
    if (prior.status === 'sending') {
      if (Date.now() - Number(prior.started) < 60000) return
      db.prepare("UPDATE deliveries SET status='uncertain' WHERE entry=? AND status='sending'").run(entry)
      return { ok: false, code: 0 }
    }
    return { ok: prior.status === 'sent', code: Number(prior.code) }
  }
  let code = 0
  try {
    const config = checkEndpoint(c)
    const url = new URL(config.url)
    const headers: Record<string, string> = { 'Idempotency-Key': entry }
    if (config.bearerVariable) headers.Authorization = 'Bearer ' + process.env[config.bearerVariable]
    const data = Object.fromEntries(
      c.fields.filter((k) => Object.hasOwn(request.formData, k)).map((k) => [k, request.formData[k]]),
    )
    let body: string | undefined
    if (config.method === 'GET') {
      for (const [key, value] of Object.entries(data)) url.searchParams.set(key, String(value))
    } else {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(
        config.webhook ? { event: 'workflow.step', requestId: request.id, entry, data } : data,
      )
    }
    const response = await fetch(url, {
      method: config.method,
      headers,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    code = response.status
    await response.body?.cancel()
  } catch {
    /* Never expose URLs, payloads, credentials or exception bodies. */
  }
  const ok = code >= 200 && code < 300
  db.prepare("UPDATE deliveries SET status=?,code=? WHERE entry=? AND status='sending'").run(
    ok ? 'sent' : code ? 'error' : 'uncertain',
    code,
    entry,
  )
  return { ok, code }
}
