import { listPendingApprovals } from './engine.ts'
import type { AppState, Persona } from './types.ts'

export interface Notice {
  id: string
  requestId: string
  executionId: string
  title: string
  message: string
  at: string
  kind: 'assigned' | 'soon' | 'late' | 'update'
  read: boolean
}

const status = {
  completed: 'Talebiniz onaylandı',
  rejected: 'Talebiniz reddedildi',
  failed: 'İşlem tamamlanamadı',
  returned: 'Düzeltme bekleniyor',
  commented: 'Yeni yorum eklendi',
} as const

// Derive notices from a viewer's restricted state. An approval is a single
// live notice. Moving to the reminder or overdue phase makes it unread again.
export function noticesFor(state: AppState, actor: Persona, now = Date.now()) {
  const items: Notice[] = []
  const owned = new Map(state.requests.map((r) => [r.id, r]))
  const executions = new Map(state.executions.map((e) => [e.id, e]))
  const entries = new Map<string, string>()
  for (const h of state.historyEvents) {
    if (h.type === 'node-entered') entries.set(h.executionId, h.id)
    const execution = executions.get(h.executionId)
    const r = execution && owned.get(execution.requestId)
    if (!r || r.ownerId !== actor.id || h.actorId === actor.id) continue
    const message =
      h.type === 'node-entered' && typeof h.data?.message === 'string'
        ? h.data.message
        : Object.hasOwn(status, h.type)
          ? status[h.type as keyof typeof status]
          : undefined
    if (!message) continue
    items.push({
      id: h.id,
      requestId: r.id,
      executionId: h.executionId,
      title: r.title || r.id,
      message,
      at: h.at,
      kind: 'update',
      read: false,
    })
  }
  for (const p of listPendingApprovals(state, actor.role, actor.id, actor.roles)) {
    const e = executions.get(p.executionId)
    const r = owned.get(p.requestId)
    const node = e?.workflowSnapshot.nodes.find((n) => n.id === p.nodeId)
    if (!e || !r || node?.type !== 'approval') continue
    const hours = p.deadline ?? 24
    const due = Date.parse(p.parkedAt) + hours * 3600000
    const remind = due - (node.config.reminder ?? Math.min(60, hours * 30)) * 60000
    const kind = now >= due ? 'late' : now >= remind ? 'soon' : 'assigned'
    const at = kind === 'assigned' ? p.parkedAt : new Date(kind === 'late' ? due : remind).toISOString()
    const label =
      kind === 'late'
        ? 'Onay süresi geçti'
        : kind === 'soon'
          ? 'Son tarih yaklaşıyor'
          : e.delegateId === actor.id
            ? 'Size atanan onay'
            : 'Onayınız bekleniyor'
    items.push({
      id: [entries.get(e.id) ?? e.id, kind, e.delegateId === actor.id ? 'personal' : 'shared'].join('/'),
      kind,
      at,
      title: r.title || r.id,
      executionId: e.id,
      requestId: r.id,
      message: label + ' · ' + node.label,
      read: false,
    })
  }
  return items.reverse().sort((a, b) => b.at.localeCompare(a.at))
}
