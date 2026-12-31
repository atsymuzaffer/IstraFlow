import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { formFieldsOf } from '../src/domain/engine.ts'
import type { Persona, AppState, FormValues, WorkflowSnapshot } from '../src/domain/types.ts'
import { Problem } from './database.ts'

const input = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[^/\\\p{Cc}]+$/u),
  content: z
    .string()
    .min(1)
    .max(1398104)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
})
export function uploadFile(db: DatabaseSync, actor: Persona, body: unknown) {
  const parsed = input.safeParse(body)
  if (!parsed.success) throw new Problem(400, 'Dosya bilgilerini kontrol edin.')
  const { name, content } = parsed.data
  const bytes = Buffer.from(content, 'base64')
  const type =
    /\.pdf$/i.test(name) &&
    bytes.toString('ascii', 0, 5) === '%PDF-' &&
    bytes.subarray(-1024).includes('%%EOF')
      ? 'application/pdf'
      : /\.png$/i.test(name) && bytes.toString('hex', 0, 8) === '89504e470d0a1a0a'
        ? 'image/png'
        : /\.jpe?g$/i.test(name) && bytes.toString('hex', 0, 3) === 'ffd8ff'
          ? 'image/jpeg'
          : ''
  if (!type || bytes.length > 1048576)
    throw new Problem(422, 'Geçerli bir PDF, PNG veya JPEG seçin. Sınır 1 MB.')
  const now = Date.now()
  const recent = db
    .prepare('SELECT count(*) AS n FROM form_files WHERE owner=? AND created>?')
    .get(actor.id, now - 3600000)
  if (Number(recent?.n) >= 60) throw new Problem(429, 'Saatlik dosya sınırına ulaştınız.')
  const id = randomUUID()
  db.prepare('INSERT INTO form_files VALUES (?,?,?,?,?,?)').run(id, actor.id, name, type, bytes, now)
  return { id, name, type }
}

export function checkFiles(
  db: DatabaseSync,
  actor: Persona,
  graph: WorkflowSnapshot,
  values: FormValues,
  previous?: FormValues,
) {
  for (const f of formFieldsOf(graph)) {
    if (f.widget !== 'attachment') continue
    const id = values[f.key]
    if (!id || id === previous?.[f.key]) continue
    if (
      typeof id !== 'string' ||
      !db.prepare('SELECT 1 FROM form_files WHERE id=? AND owner=?').get(id, actor.id)
    )
      throw new Problem(403, 'Yalnızca kendi yüklediğiniz dosyayı ekleyebilirsiniz.')
  }
}

// Only consult the actor's redacted request view. A string in an unrelated
// text field or a request whose field has been hidden cannot grant access.
export function readFileFor(db: DatabaseSync, actor: Persona, id: string, view: () => AppState) {
  const file = db.prepare('SELECT owner,name,mime,content FROM form_files WHERE id=?').get(id)
  const missing = () => new Problem(404, 'Dosya bulunamadı.')
  if (!file) throw missing()
  if (file.owner !== actor.id) {
    const state = view()
    const graphs = new Map(state.executions.map((e) => [e.requestId, e.workflowSnapshot]))
    if (
      !state.requests.some((r) => {
        const graph = graphs.get(r.id)
        return graph && formFieldsOf(graph).some((f) => f.widget === 'attachment' && r.formData[f.key] === id)
      })
    )
      throw missing()
  }
  return { name: String(file.name), type: String(file.mime), bytes: Buffer.from(file.content as Uint8Array) }
}
