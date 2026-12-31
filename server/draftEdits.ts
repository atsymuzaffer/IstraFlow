import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Workflow, Persona } from '../src/domain/types.ts'
import { permitted } from '../src/domain/access.ts'
import { freePosition } from '../src/domain/placement.ts'
import { renameDependencies } from '../src/domain/fields.ts'
import { Problem } from './database.ts'

// Longest path in a DAG puts a join after its deepest parent. Leave space
// for disconnected fragments and keep unfinished cyclic drafts editable.
export function alignDraft(w: Workflow) {
  const incoming = new Map(w.nodes.map((n) => [n.id, 0]))
  const children = new Map<string, string[]>()
  for (const e of w.edges) {
    incoming.set(e.targetNodeId, (incoming.get(e.targetNodeId) ?? 0) + 1)
    const row = children.get(e.sourceNodeId) ?? []
    row.push(e.targetNodeId)
    children.set(e.sourceNodeId, row)
  }
  const queue = w.nodes
    .filter((n) => !incoming.get(n.id))
    .sort((a, b) => Number(b.type === 'start') - Number(a.type === 'start') || a.position.y - b.position.y)
    .map((n) => n.id)
  const depth = new Map<string, number>()
  const levels = new Map<number, string[]>()
  const place = (id: string, level: number) => {
    const row = levels.get(level) ?? []
    row.push(id)
    levels.set(level, row)
  }
  for (const id of queue) {
    const level = depth.get(id) ?? 0
    place(id, level)
    for (const next of children.get(id) ?? []) {
      depth.set(next, Math.max(depth.get(next) ?? 0, level + 1))
      incoming.set(next, incoming.get(next)! - 1)
      if (!incoming.get(next)) queue.push(next)
    }
  }
  const last = levels.size
  for (const n of w.nodes) if (incoming.get(n.id)) place(n.id, last)
  const widest = Math.max(1, ...Array.from(levels.values(), (row) => row.length))
  const nodes = new Map(w.nodes.map((n) => [n.id, n]))
  for (const [level, row] of levels)
    row.forEach((id, i) => {
      const n = nodes.get(id)!
      const pill = n.type === 'start' || n.type === 'end'
      n.position = { x: 32 + level * 300, y: 40 + (i + (widest - row.length) / 2) * 144 + (pill ? 24 : 0) }
    })
}

export function pasteStep(w: Workflow, id: string) {
  const original = w.nodes.find((n) => n.id === id)
  if (!original || original.type === 'start') throw new Problem(422, 'Başlangıç dışında bir adım seçin.')
  const node = structuredClone(original)
  node.id = randomUUID()
  node.label = (node.label ?? node.type).slice(0, 187) + ' kopyası'
  node.position = freePosition(w.nodes, { x: original.position.x, y: original.position.y + 144 })
  if (node.type === 'form') {
    const keys = new Set(
      w.nodes.flatMap((n) => (n.type === 'form' ? n.config.fields.map((f) => f.key.toLowerCase()) : [])),
    )
    let i = 1
    for (const f of node.config.fields) {
      while (keys.has('kopya' + i)) i++
      const key = 'kopya' + i++
      node.config.fields = node.config.fields.map((other) => ({
        ...renameDependencies(other, f.key, key),
        key: other.key === f.key ? key : other.key,
      }))
    }
  }
  if (node.type === 'automation') {
    const c = node.config
    if (c.kind === 'fork') delete c.review
    if (c.kind === 'route') c.routes = []
    if (c.kind === 'read') {
      delete c.empty
      delete c.error
    }
    if (c.kind === 'http') delete c.error
    if (c.kind === 'read' || c.kind === 'set') c.name = 'v_' + node.id.replaceAll('-', '')
  }
  w.nodes.push(node)
  return node.id
}

export function rememberEdit(
  db: DatabaseSync,
  actor: Persona,
  revision: number,
  before: string,
  w: Workflow,
) {
  if (w.lifecycle !== 'draft') {
    db.prepare('DELETE FROM draft_edits WHERE workflow=?').run(w.id)
    return
  }
  const after = JSON.stringify(w)
  if (before === after) return
  db.prepare('DELETE FROM draft_edits WHERE workflow=? AND (actor<>? OR undone=1)').run(w.id, actor.id)
  db.prepare('INSERT INTO draft_edits(workflow,revision,actor,before,after) VALUES(?,?,?,?,?)').run(
    w.id,
    revision,
    actor.id,
    before,
    after,
  )
  db.prepare(
    `DELETE FROM draft_edits WHERE workflow=? AND revision NOT IN
 (SELECT revision FROM draft_edits WHERE workflow=? ORDER BY revision DESC LIMIT 25)`,
  ).run(w.id, w.id)
}

export function restoreEdit(db: DatabaseSync, actor: Persona, w: Workflow, redo: boolean) {
  const row = db
    .prepare(
      'SELECT * FROM draft_edits WHERE workflow=? AND actor=? AND undone=? ORDER BY revision ' +
        (redo ? 'ASC' : 'DESC') +
        ' LIMIT 1',
    )
    .get(w.id, actor.id, +redo)
  if (!row || row[redo ? 'before' : 'after'] !== JSON.stringify(w))
    throw new Problem(422, redo ? 'Yinelenecek işlem yok.' : 'Geri alınacak işlem yok.')
  const next: Workflow = JSON.parse(String(row[redo ? 'after' : 'before']))
  for (const n of next.nodes) {
    if (
      (n.type === 'sql' || (n.type === 'automation' && n.config.kind === 'http')) &&
      (!permitted(actor, 'sources') || !permitted(actor, 'write'))
    )
      throw new Problem(403, 'Yazma yetkisi gerekiyor.')
    if (n.type === 'automation' && n.config.kind === 'read' && !permitted(actor, 'sources'))
      throw new Problem(403, 'Veri kaynağı yetkisi gerekiyor.')
  }
  db.prepare('UPDATE draft_edits SET undone=? WHERE revision=?').run(+!redo, row.revision)
  return next
}
