import type { DatabaseSync } from 'node:sqlite'
import type { Persona } from '../src/domain/types.ts'
import { noticesFor } from '../src/domain/notifications.ts'
import { visibleState } from './commands.ts'
import { readWorkspace, transaction } from './database.ts'

// Receipts are account-local. Reading notices must never move the workflow
// revision or invalidate an unrelated form in another user's browser.
export function notifications(db: DatabaseSync, actor: Persona, mark?: string[]) {
  function collect() {
    const visible = visibleState(readWorkspace(db).state, actor)
    const recent = noticesFor(visible, actor).slice(0, 100)
    const selected = new Set(mark)
    const save = db.prepare('INSERT OR IGNORE INTO read_notices VALUES (?,?)')
    const seen = db.prepare('SELECT 1 FROM read_notices WHERE user_id=? AND notice=?')
    for (const item of recent) {
      if (selected.has(item.id)) save.run(actor.id, item.id)
      item.read = !!seen.get(actor.id, item.id)
    }
    return { userId: actor.id, items: recent }
  }
  return mark ? transaction(db, collect) : collect()
}
