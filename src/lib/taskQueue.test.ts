import { describe, expect, it } from 'vitest'
import { emptyQueueFilter, queuePage } from './taskQueue'
import type { Request } from '../domain/types'

function task(i: number, family = 'stock') {
  const workflowId = family + '-' + (i % 2)
  const request: Request = {
    id: 'request-' + String(i).padStart(6, '0'),
    title: 'Kırtasiye ' + i,
    createdAt: '2025-01-01',
    status: 'in-progress',
    formData: { notes: 'PRIVATE' },
    workflowId,
  }
  return {
    request,
    workflow: { id: workflowId, name: family === 'stock' ? 'Stok' : 'Sipariş', familyId: family },
    submitter: 'İpek',
    node: { label: 'İnceleme' },
    approval: { role: 'Manager' },
  }
}
const tasks = Array.from({ length: 41 }, (_, i) => task(i + 1))

describe('pending task navigation', () => {
  it('finds full IDs, displayed numbers and Turkish names across metadata in any order', () => {
    for (const query of ['KIRTASİYE  İPEK inceleme #000015', 'Yönetici STOK kirtasiye request-000015']) {
      expect(queuePage(tasks, { process: '', query }).rows).toEqual([tasks[14]])
    }
    expect(queuePage(tasks, { process: '', query: 'private' }).total).toBe(0)
    const unrelated = { ...tasks[0], request: { ...tasks[0].request, id: 'aa25bb-123456' } }
    expect(queuePage([unrelated, tasks[24]], { process: '', query: 'kirtasiye 25' }).rows).toEqual([
      tasks[24],
    ])
    expect(queuePage([unrelated], { process: '', query: '123456' }).total).toBe(1)
  })
  it('groups workflow versions, leaving other process choices available', () => {
    const result = queuePage([...tasks, task(42, 'order')], { query: 'İpek', process: 'stock' })
    expect(result.processes).toEqual([
      ['order', 'Sipariş'],
      ['stock', 'Stok'],
    ])
    expect(result.total).toBe(41)
  })
  it('opens the selected page and clamps after the last item is resolved', () => {
    const page = queuePage(tasks, emptyQueueFilter, tasks.at(-1))
    expect(page.page).toBe(2)
    expect(page.rows).toEqual([tasks[40]])
    const remaining = queuePage(tasks.slice(0, -1), { ...emptyQueueFilter, page: page.page })
    expect(remaining.page).toBe(1)
    expect(remaining.rows).toEqual(tasks.slice(20, 40))
    expect(queuePage(tasks, { ...emptyQueueFilter, page: 0 }, tasks[40]).rows).toEqual(tasks.slice(0, 20))
  })
  it('includes corrections without approval metadata and handles empty results', () => {
    const correction = { request: task(42).request }
    expect(queuePage([correction], { query: '#000042', process: '' }).rows).toEqual([correction])
    expect(queuePage([], { ...emptyQueueFilter, page: 2 })).toMatchObject({ page: 0, rows: [], total: 0 })
  })
})
