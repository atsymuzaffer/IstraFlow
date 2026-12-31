import { t } from './i18n'
import { listPendingApprovals, overdue } from '../domain/engine'
import type { AppState } from '../domain/types'
import { requestTitle } from './requests'
import { requestStatusLabel } from './trLabels'

export function overview(state: AppState, now: number) {
  const pending = listPendingApprovals(state)
  const queues = new Map<string, { role: string; count: number; oldest: string; late:boolean }>()
  for (const item of pending) {
    const queue = queues.get(item.role) ?? { role: item.role, count: 0, oldest: item.parkedAt, late:false }
    if (overdue(item.parkedAt,now,item.deadline)) queue.late=true
    queue.count++
    if (queue.oldest > item.parkedAt) queue.oldest = item.parkedAt
    queues.set(item.role, queue)
  }
  return {
    pending: pending.length,
    late: pending.filter(p => overdue(p.parkedAt, now,p.deadline)).length,
    queues: Array.from(queues.values()).sort((a,b) => a.oldest.localeCompare(b.oldest)),
  }
}

export function searchHistory(state: AppState, query: string) {
  const requests = new Map(state.requests.map(r => [r.id, r]))
  const executions = new Map(state.executions.map(e => [e.id, e.requestId]))
  const terms = query.trim().toLocaleLowerCase('tr').split(/\s+/)
  return state.historyEvents.slice().reverse().flatMap(event => {
    if (event.type === 'node-entered' || event.type === 'completed') return []
    const request = requests.get(executions.get(event.executionId) ?? '')
    if (!request) return []
    const title = requestTitle(request)
    const text = [title, request.id, requestStatusLabel(request.status), event.actor,
      event.data?.actionLabel, event.data?.outcome, event.data?.comment, event.data?.recipient, event.data?.name, event.at]
      .join(' ').toLocaleLowerCase('tr')
    return terms.every(term => text.includes(term)) ? [{ request, event, title }] : []
  })
}

export function changes(before: AppState, after: AppState) {
  const actor = after.personas[0]
  const pending = (state: AppState) => listPendingApprovals(state, actor.role, actor.id)
    .map(p => p.executionId + ':' + p.nodeId)
  const oldQueue = new Set(pending(before))
  const previous = new Map(before.requests.map(r => [r.id, r.status]))
  const oldEvents = new Set(before.historyEvents.map(e => e.id))
  const notices = []
  if (pending(after).some(key => !oldQueue.has(key))) notices.push(t('Yeni bir onay bekliyor.'))
  if (after.requests.some(r => r.ownerId === actor.id && previous.get(r.id) === 'in-progress'
    && r.status !== 'in-progress')) notices.push(t('Talebiniz sonuçlandı.'))
  if (after.historyEvents.some(e => e.type === 'commented' && !oldEvents.has(e.id))) {
    notices.push(t('Yeni yorum var.'))
  }
  if (!notices.length && JSON.stringify(before) !== JSON.stringify(after)) notices.push(t('Kayıtlar güncellendi.'))
  return notices.join(' ')
}
