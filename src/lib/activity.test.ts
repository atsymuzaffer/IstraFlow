import { expect, test } from 'vitest'
import { approveExecution, submitRequest } from '../domain/engine'
import { seedAppState } from '../domain/seed'
import { changes, overview, searchHistory } from './activity'

test('activity reflects the current step SLA, decisions and Turkish history search', () => {
  const start = seedAppState()
  const [owner, manager] = start.personas
  const { state } = submitRequest(start, {
    actor: owner, workflowId: start.workflows[0].id,
    formData: { product: 'İşlemci', quantity: 1, unitPrice: 20 },
  })
  const execution = state.executions[0]
  const entered = Date.parse(execution.updatedAt)
  expect(overview(state, entered + 86400000)).toMatchObject({
    pending: 1, late: 1, queues: [{ role: 'Manager', count: 1 }],
  })
  expect(overview(state, entered + 86399999).late).toBe(0)
  expect(changes(start, { ...state, personas: [manager] })).toContain('Yeni bir onay')
  state.requests[0].ownerId = owner.id
  const { state: approved } = approveExecution(state, {
    actor: manager, executionId: execution.id, comment: 'Öncelikli',
  })
  expect(changes(state, approved)).toContain('sonuçlandı')
  expect(changes(approved, approved)).toBe('')
  expect(searchHistory(approved, 'işlemci öncelikli')).toHaveLength(1)
  expect(searchHistory(approved, 'bulunmuyor')).toHaveLength(0)
  expect(overview(approved, entered + 86400000).queues).toEqual([])
})
