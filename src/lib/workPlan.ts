export type Lane = 'shared' | 'mine' | 'late' | 'returned'
export type PlannedWork = { request: { id: string } } & (
  | { due: Date; personal: boolean; late: boolean; claimable: boolean }
  | { due?: undefined }
)

export function laneOf(item: PlannedWork): Lane {
  if (!item.due) return 'returned'
  return item.late ? 'late' : item.personal ? 'mine' : 'shared'
}

export function canDrop(item: PlannedWork, target: Lane) {
  return target === 'mine' && item.due !== undefined && item.claimable && laneOf(item) === 'shared'
}

// Local civil dates. A daylight-saving change need not span 24 hours.
export function dayKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
}
export function monthDays(date: Date, offset = 0) {
  const year = date.getFullYear(),
    month = date.getMonth() + offset
  return Array.from(
    { length: new Date(year, month + 1, 0).getDate() },
    (_, i) => new Date(year, month, i + 1, 12),
  )
}
export function planWork<T extends PlannedWork>(items: T[]) {
  const lanes: Record<Lane, T[]> = { shared: [], mine: [], late: [], returned: [] }
  const days = new Map<string, T[]>()
  for (const item of items) {
    lanes[laneOf(item)].push(item)
    if (item.due) {
      const key = dayKey(item.due)
      if (!days.has(key)) days.set(key, [])
      days.get(key)!.push(item)
    }
  }
  return { lanes, days }
}
