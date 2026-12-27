import { test } from 'node:test'
import assert from 'node:assert/strict'
import { performanceSummary } from './performance.ts'
import type { Execution } from '../src/domain/types.ts'
import type { PendingApproval } from '../src/domain/engine.ts'

test('charts use Istanbul calendar boundaries and separate decisions from cancellations', () => {
  const now = Date.parse('2026-01-01T22:00:00Z')
  const createdAt = '2026-01-01T20:59:59Z',
    updatedAt = '2026-01-01T21:00:00Z'
  const executions = ['approved', 'rejected', 'cancelled', 'running'].map((status) => ({
    status,
    createdAt,
    updatedAt,
  })) as Execution[]
  const pending = [
    { role: 'A', parkedAt: createdAt, deadline: 2 },
    { role: 'B', parkedAt: updatedAt, deadline: 1 },
  ] as PendingApproval[]
  const { days, roles } = performanceSummary(executions, pending, now)
  assert.deepEqual(days.slice(-2), [
    { date: '2026-01-01', started: 4, decided: 0 },
    { date: '2026-01-02', started: 0, decided: 2 },
  ])
  assert.deepEqual(roles, [
    { role: 'B', waiting: 1, late: 1 },
    { role: 'A', waiting: 1, late: 0 },
  ])
})
