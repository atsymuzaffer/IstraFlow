import type { AppState, HistoryEvent, Persona } from '../domain/types'
import { requestTitle } from './requests'

export const historyFilters = {
  recent: 'Son hareketler',
  started: 'Başlattığım',
  involved: 'Dahil olduğum',
  completed: 'Tamamladığım',
  comments: 'Yorumlar',
}
export type HistoryTab = keyof typeof historyFilters
export function personalHistory(
  state: AppState,
  actor: Persona,
  tab: HistoryTab,
  query: string,
  from: string,
  to: string,
) {
  const entries = new Map<string, HistoryEvent[]>()
  const requests = new Map(state.requests.map((r) => [r.id, r]))
  for (const e of state.historyEvents) {
    if (!entries.has(e.executionId)) entries.set(e.executionId, [])
    entries.get(e.executionId)!.push(e)
  }
  const search = query.trim().toLocaleLowerCase('tr')
  const start = from ? new Date(from + 'T00:00:00').getTime() : -Infinity
  const end = to ? new Date(to + 'T23:59:59.999').getTime() : Infinity
  return state.executions
    .flatMap((execution) => {
      const request = requests.get(execution.requestId)
      if (!request) return []
      const events = entries.get(execution.id) ?? []
      const submitted = events.find((e) => e.type === 'submitted')
      const sender = submitted?.actor ?? ''
      if (![sender, requestTitle(request), request.id].join(' ').toLocaleLowerCase('tr').includes(search))
        return []
      const matching = events.filter((e) => {
        if (+new Date(e.at) < start || +new Date(e.at) > end) return false
        switch (tab) {
          case 'started':
            return e.type === 'submitted' && request.ownerId === actor.id
          case 'completed':
            return e.actorId === actor.id && ['approved', 'rejected', 'returned'].includes(e.type)
          case 'comments':
            return e.type === 'commented'
          case 'involved':
            return e.actorId === actor.id || e.data?.recipientId === actor.id
          case 'recent':
            return true
        }
      })
      const last = matching.at(-1)
      if (!last) return []
      return [
        {
          request,
          sender,
          last,
          step: execution.workflowSnapshot.nodes.find((n) => n.id === last.nodeId)?.label,
        },
      ]
    })
    .sort((a, b) => b.last.at.localeCompare(a.last.at))
}
