import type { DatabaseSync } from 'node:sqlite'
import type { Persona } from '../src/domain/types.ts'
import { noticesFor } from '../src/domain/notifications.ts'
import { notificationView } from './workspaceView.ts'
import { transaction } from './database.ts'

// Receipts are account-local. Reading notices must never move the workflow
// revision or invalidate an unrelated form in another user's browser.
export function notifications(db: DatabaseSync, actor: Persona, mark?: string[]) {
  function collect() {
    const visible = notificationView(db, actor)
    const recent = noticesFor(visible, actor).slice(0, 100)
    if (mark?.length) {
      const selected = new Set(mark)
      const save = db.prepare('INSERT OR IGNORE INTO read_notices VALUES (?,?)')
      for (const item of recent) if (selected.has(item.id)) save.run(actor.id, item.id)
    }
    const seen = db
      .prepare(
        'SELECT notice FROM read_notices WHERE user_id=? AND notice IN (SELECT value FROM json_each(?))',
      )
      .all(actor.id, JSON.stringify(recent.map((item) => item.id)))
    const read = new Set(seen.map((row) => row.notice))
    for (const item of recent) item.read = read.has(item.id)
    return { userId: actor.id, items: recent }
  }
  return mark ? transaction(db, collect) : collect()
}
