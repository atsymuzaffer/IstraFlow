import { expect, it } from 'vitest'
import { baseState, seededWorkflow } from './testkit'
import { simulatePath } from './simulation'

it('follows the combined rule and computed total without touching the workflow', () => {
  const { roles } = baseState()
  const w = structuredClone(seededWorkflow())
  const condition = w.nodes.find((n) => n.type === 'condition')!
  condition.config.group = { mode: 'any', rules: [{ field: 'quantity', operator: 'gt', value: 5 }] }
  const before = structuredClone(w)
  const sample = { product: 'Cable', quantity: 6, unitPrice: 100 }
  const trace = simulatePath(w, roles, sample)
  expect(trace.find((step) => step.evaluation)?.evaluation).toEqual({
    matched: true,
    results: [false, true],
  })
  expect(trace.map((s) => s.node.id)).toContain('n-approval-finance')
  expect(simulatePath(w, roles, { ...sample, quantity: 1 }).map((s) => s.node.id)).not.toContain(
    'n-approval-finance',
  )
  expect(() => simulatePath(w, roles, { ...sample, total: 999 })).toThrow()
  expect(w).toEqual(before)
})

it('shows a write step without interpreting it or executing it', () => {
  const w = structuredClone(seededWorkflow())
  const i = w.nodes.findIndex((n) => n.id === 'n-approval-manager-low')
  w.nodes[i] = {
    type: 'sql',
    id: w.nodes[i].id,
    position: w.nodes[i].position,
    config: { connection: 'Unconfigured', statement: 'INSERT INTO Tickets (Id) VALUES (@_requestId)' },
  }
  const trace = simulatePath(w, baseState().roles, { product: 'Test', quantity: 1, unitPrice: 10 })
  expect(trace.map((s) => s.node.type)).toEqual(['start', 'form', 'condition', 'sql', 'end'])
})
