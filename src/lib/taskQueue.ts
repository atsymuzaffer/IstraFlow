import type { Request, Workflow } from '../domain/types'
import { requestTitle } from './requests'
import { roleLabel } from './trLabels'

interface QueueEntry {
  request: Request
  workflow?: Pick<Workflow, 'id' | 'name' | 'familyId'>
  submitter?: string | null
  node?: { label?: string }
  approval?: { role: string }
}

export interface QueueFilter {
  query: string
  process: string
  page?: number
}

export const emptyQueueFilter: QueueFilter = { query: '', process: '' }
const pageSize = 20

function normalize(value: string) {
  return value.normalize('NFC').toLocaleLowerCase('tr').replaceAll('ı', 'i')
}

function processId(entry: QueueEntry) {
  return entry.workflow?.familyId ?? entry.request.workflowId
}

/** Only searches already-authorized task metadata, never raw form data. */
export function queuePage<T extends QueueEntry>(entries: T[], filter: QueueFilter, selected?: T | null) {
  const processes = new Map<string, string>()
  const words = normalize(filter.query).trim().split(/\s+/).filter(Boolean)
  const results = entries.filter((entry) => {
    const { request, workflow, submitter, node, approval } = entry
    const id = processId(entry)
    if (workflow) processes.set(id, workflow.name)
    if (filter.process && filter.process !== id) return false
    if (!words.length) return true
    const text = normalize(
      [
        requestTitle(request),
        workflow?.name,
        submitter,
        node?.label,
        approval && roleLabel(approval.role),
      ].join(' '),
    )
    // A short number in a title should not match an arbitrary part of a UUID.
    const idText = normalize(request.id)
    const suffix = idText.slice(-6)
    return words.every(
      (word) => text.includes(word) || word === idText || word === suffix || word === '#' + suffix,
    )
  })
  const total = results.length
  const last = Math.max(0, Math.ceil(total / pageSize) - 1)
  const target = selected ? Math.floor(results.indexOf(selected) / pageSize) : 0
  const page = Math.min(last, Math.max(0, filter.page ?? target))
  const start = page * pageSize
  return {
    matches: results,
    rows: results.slice(start, start + pageSize),
    total,
    start,
    page,
    last,
    processes: [...processes.entries()].sort((a, b) => a[1].localeCompare(b[1], 'tr')),
  }
}
