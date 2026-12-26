import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { permitted } from '../src/domain/access.ts'
import { inspectTarget, requestColumn } from './mutation.ts'
import { parseMutation } from '../src/domain/mutation.ts'
import type { AppState, Persona } from '../src/domain/types.ts'
import type {
  JournalPage,
  JournalEntry,
  WriteReview,
  WriteStatus,
  ReviewDecision,
} from '../src/domain/writeReviews.ts'
import { Problem, readWorkspace, transaction } from './database.ts'

interface JournalRow {
  execution: string
  node: string
  request: string
  status: WriteStatus
  started: string
  decision: ReviewDecision | null
  latest: number
}

function requireAccess(actor: Persona) {
  if (!permitted(actor, 'reports') || !permitted(actor, 'write'))
    throw new Problem(403, 'SQL işlem kayıtlarını görüntüleme yetkiniz yok.')
}

function category(row: JournalRow): JournalEntry['category'] {
  if (row.status === 'check' && (row.decision === 'applied' || row.decision === 'absent')) return 'reviewed'
  return ['pending', 'check', 'unclaimed'].includes(row.status) ? 'open' : 'completed'
}

// A process can exit between parking the execution and recording its SQL claim.
// Include that gap without ever claiming or running the write from the journal.
function journalRows(db: DatabaseSync, state: AppState, unresolvedOnly = false) {
  const latest = db.prepare(`SELECT revision, decision FROM write_reviews
    WHERE execution=? AND node=? ORDER BY revision DESC LIMIT 1`)
  const rows = db
    .prepare(
      `SELECT w.execution,w.node,w.request_id AS request,w.status,w.started,
      r.decision, COALESCE(r.revision,0) AS latest FROM writes w
    LEFT JOIN write_reviews r ON r.revision=(
      SELECT revision FROM write_reviews WHERE execution=w.execution AND node=w.node
      ORDER BY revision DESC LIMIT 1
    ) ${unresolvedOnly ? "WHERE w.status IN ('pending','check')" : ''}`,
    )
    .all() as unknown as JournalRow[]
  const claimed = new Set(rows.map((row) => JSON.stringify([row.execution, row.node])))
  for (const e of state.executions) {
    if (e.status !== 'running' || !e.currentNodeId) continue
    if (!e.workflowSnapshot.nodes.some((node) => node.id === e.currentNodeId && node.type === 'sql'))
      continue
    if (claimed.has(JSON.stringify([e.id, e.currentNodeId]))) continue
    const review = latest.get(e.id, e.currentNodeId)
    rows.push({
      execution: e.id,
      node: e.currentNodeId,
      request: e.requestId,
      status: 'unclaimed',
      started: e.updatedAt,
      latest: Number(review?.revision ?? 0),
      decision: (review?.decision as ReviewDecision) ?? null,
    })
  }
  return rows
}

export function unresolvedWrites(db: DatabaseSync, state: AppState) {
  return journalRows(db, state, true)
    .filter((r) => category(r) === 'open')
    .sort((a, b) => b.started.localeCompare(a.started))
    .map(({ request, node, status, started }) => ({ request, node, status, started }))
}

const filters = z.strictObject({
  filter: z.enum(['open', 'reviewed', 'completed', 'all']).default('open'),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  query: z.string().trim().max(128).default(''),
})
const normalize = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr').replaceAll('ı', 'i')

export function writeJournal(db: DatabaseSync, actor: Persona, query: unknown): JournalPage {
  requireAccess(actor)
  const input = filters.safeParse(query)
  if (!input.success) throw new Problem(400, 'SQL kayıt filtresini kontrol edin.')
  const { filter, page, query: search } = input.data
  const { state } = readWorkspace(db)
  const executions = new Map(state.executions.map((e) => [e.id, e]))
  const workflows = new Map(state.workflows.map((w) => [w.id, w]))
  const rows = journalRows(db, state)
  const terms = normalize(search).split(/\s+/).filter(Boolean)
  const matches: JournalEntry[] = []
  let open = 0
  for (const row of rows) {
    const group = category(row)
    if (group === 'open') open++
    if (filter !== 'all' && group !== filter) continue
    const execution = executions.get(row.execution)
    const workflow = execution && workflows.get(execution.workflowId)
    const node = execution?.workflowSnapshot.nodes.find((n) => n.id === row.node)
    const config = node?.type === 'sql' ? node.config : undefined
    let table = '',
      operation = ''
    let canInspect = false
    if (config) {
      try {
        const parsed = parseMutation(config.statement)
        canInspect =
          row.status === 'check' &&
          group === 'open' &&
          permitted(actor, 'sources') &&
          !!requestColumn(parsed)
        table = parsed.table
        operation = parsed.operation
      } catch {
        // A legacy statement that cannot be parsed must not expose raw SQL.
      }
    }
    const entry: JournalEntry = {
      execution: row.execution,
      node: row.node,
      request: row.request,
      started: row.started,
      status: row.status,
      latest: row.latest,
      category: group,
      workflow: workflow?.name ?? '',
      version: workflow?.version ?? 1,
      label: node?.label || row.node,
      connection: config?.connection ?? '',
      table,
      operation,
      each: !!config?.each,
      canInspect,
      reviews: [],
    }
    const text = normalize(
      [
        entry.request,
        '#' + entry.request.slice(-6),
        entry.workflow,
        entry.label,
        entry.connection,
        table,
        operation,
      ].join(' '),
    )
    if (terms.every((term) => text.includes(term))) matches.push(entry)
  }
  matches.sort(
    (a, b) =>
      b.started.localeCompare(a.started) ||
      a.execution.localeCompare(b.execution) ||
      a.node.localeCompare(b.node),
  )
  const size = 20
  const pages = Math.max(1, Math.ceil(matches.length / size))
  const current = Math.min(page, pages)
  const start = (current - 1) * size
  const entries = matches.slice(start, start + size)
  const history =
    db.prepare(`SELECT r.revision,r.observed,r.reviewer,r.decision,r.note,a.at FROM write_reviews r
    JOIN audit a ON a.revision=r.revision WHERE r.execution=? AND r.node=? AND r.revision<=? ORDER BY r.revision DESC`)
  for (const entry of entries) {
    if (entry.latest)
      entry.reviews = history.all(entry.execution, entry.node, entry.latest) as unknown as WriteReview[]
  }
  return { entries, start, total: matches.length, page: current, pages, open }
}

const id = z.string().min(1).max(128)
const reference = z.strictObject({
  userId: id,
  execution: id,
  node: id,
  request: id,
  started: z.string().max(64),
  status: z.enum(['pending', 'check', 'unclaimed']),
  latest: z.number().int().nonnegative(),
})
const review = reference.extend({
  decision: z.enum(['note', 'applied', 'absent', 'reopen']),
  note: z.string().trim().min(1).max(1000),
  verified: z.boolean(),
})

function matchReview(db: DatabaseSync, actor: Persona, data: z.infer<typeof reference>) {
  if (data.userId !== actor.id) throw new Problem(403, 'Oturum değişti. Sayfayı yenileyin.')
  const { state, revision } = readWorkspace(db)
  const row = journalRows(db, state, true).find(
    (r) => r.execution === data.execution && r.node === data.node,
  )
  if (
    !row ||
    row.status !== data.status ||
    row.latest !== data.latest ||
    row.request !== data.request ||
    row.started !== data.started
  )
    throw new Problem(409, 'SQL işlem kaydı değişti. Yenileyip son durumu kontrol edin.')
  return { row, state, revision }
}

// No connection, statement, target identifier or filter value from the UI.
// Never hold a workspace write transaction across external reads.
export async function inspectReviewedTarget(db: DatabaseSync, current: () => Persona, body: unknown) {
  const input = reference.safeParse(body)
  function allowed() {
    const actor = current()
    requireAccess(actor)
    if (!permitted(actor, 'sources')) throw new Problem(403, 'Veri kaynağı yetkiniz yok.')
    if (!input.success) throw new Problem(400, 'İşlem bilgilerini kontrol edin.')
    const { row, state } = matchReview(db, actor, input.data)
    if (row.status !== 'check' || category(row) !== 'open')
      throw new Problem(422, 'Yalnızca doğrulanamayan açık işlemler kontrol edilebilir.')
    const execution = state.executions.find((e) => e.id === row.execution && e.requestId === row.request)
    const node = execution?.workflowSnapshot.nodes.find((n) => n.id === row.node)
    if (!execution || node?.type !== 'sql') throw new Problem(422, 'SQL adımı bulunamadı.')
    return { config: node.config, graph: execution.workflowSnapshot, requestId: execution.requestId }
  }
  const { config, graph, requestId } = allowed()
  const result = await inspectTarget(config, graph, requestId)
  allowed()
  return result
}

// Only annotate the journal. Never change an execution outcome, contact the
// target, or imply that an operator observation is a successful SQL response.
export function reviewWrite(db: DatabaseSync, current: () => Persona, body: unknown) {
  return transaction(db, () => {
    const actor = current()
    requireAccess(actor)
    const input = review.safeParse(body)
    if (!input.success) throw new Problem(400, 'İşlem bilgilerini ve inceleme notunu kontrol edin.')
    const data = input.data
    const { row, revision } = matchReview(db, actor, data)
    if ((category(row) === 'reviewed') !== (data.decision === 'reopen'))
      throw new Problem(422, 'İnceleme durumu bu işlem için uygun değil.')
    if (data.decision === 'applied' || data.decision === 'absent') {
      if (row.status !== 'check') throw new Problem(422, 'Devam eden bir işlem kapatılamaz.')
      if (!data.verified) throw new Problem(422, 'Hedef sistemdeki sonucu doğrulayın.')
    }
    const next = revision + 1
    db.prepare('UPDATE workspace SET revision=? WHERE id=1').run(next)
    db.prepare('INSERT INTO audit VALUES (?,?,?,?,?)').run(
      next,
      actor.id,
      'sql-review-' + data.decision,
      row.request,
      new Date().toISOString(),
    )
    db.prepare(
      `INSERT INTO write_reviews(revision,execution,node,request_id,observed,reviewer,note,decision)
       VALUES(?,?,?,?,?,?,?,?)`,
    ).run(next, row.execution, row.node, row.request, row.status, actor.name, data.note, data.decision)
    return { revision: next }
  })
}
