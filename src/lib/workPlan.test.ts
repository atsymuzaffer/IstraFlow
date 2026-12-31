import { describe, expect, it } from 'vitest'
import { canDrop, dayKey, monthDays, planWork, type PlannedWork } from './workPlan'
import { emptyQueueFilter, queuePage } from './taskQueue'

const shared = {
  request: { id: 'shared' },
  due: new Date(2028, 1, 29, 23, 59),
  personal: false,
  late: false,
  claimable: true,
}
const mine = { ...shared, request: { id: 'mine' }, personal: true, claimable: false }
const returned = { request: { id: 'fix' } }
const late = { ...shared, request: { id: 'late' }, late: true, claimable: false, due: new Date(2028, 1, 28) }

describe('personal work views', () => {
  it('counts each task once, leaving undated corrections out of deadline cells', () => {
    const rows: PlannedWork[] = [shared, mine, returned, late]
    const { lanes, days } = planWork(rows)
    expect(lanes).toEqual({ shared: [shared], mine: [mine], returned: [returned], late: [late] })
    expect(days.get('2028-02-29')).toEqual([shared, mine])
    expect([...days.values()].flat().length + lanes.returned.length).toBe(rows.length)
  })
  it('allows only eligible shared claims', () => {
    expect(canDrop(shared, 'mine')).toBe(true)
    for (const item of [mine, returned, late, { ...shared, claimable: false }])
      expect(canDrop(item, 'mine')).toBe(false)
    expect(canDrop(shared, 'late')).toBe(false)
    expect(canDrop(shared, 'returned')).toBe(false)
  })
  it('handles local midnight, leap days and year boundaries without month overflow', () => {
    expect(monthDays(new Date(2028, 0, 31), 1)).toHaveLength(29)
    expect(dayKey(monthDays(new Date(2028, 0, 31), -1)[0])).toBe('2027-12-01')
    expect(dayKey(new Date(2028, 2, 1, 0, 0))).toBe('2028-03-01')
  })
  it('groups all matching pages and excludes filtered-out tasks', () => {
    const entries = Array.from({ length: 43 }, (_, i) => ({
      ...shared,
      request: {
        id: String(i),
        title: i ? 'Kontrol' : 'Başvuru',
        workflowId: 'w',
        createdAt: '2028-01-01',
        status: 'in-progress' as const,
        formData: {},
      },
    }))
    const page = queuePage(entries, { ...emptyQueueFilter, query: 'kontrol', page: 2 })
    expect(page.rows).toHaveLength(2)
    expect(planWork(page.matches).lanes.shared).toHaveLength(42)
    expect(planWork(page.matches).days.get('2028-02-29')).toHaveLength(42)
  })
})
