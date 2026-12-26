export type WriteStatus = 'check' | 'pending' | 'unclaimed' | 'INSERT' | 'UPDATE' | 'DELETE'
export type ReviewDecision = 'note' | 'applied' | 'absent' | 'reopen'
export type JournalFilter = 'open' | 'reviewed' | 'completed' | 'all'
export interface WriteReview {
  revision: number
  reviewer: string
  observed: WriteStatus
  decision: ReviewDecision
  note: string
  at: string
}
export interface JournalEntry {
  execution: string
  request: string
  node: string
  workflow: string
  version: number
  label: string
  connection: string
  table: string
  operation: string
  each: boolean
  canInspect: boolean
  started: string
  status: WriteStatus
  category: Exclude<JournalFilter, 'all'>
  latest: number
  reviews: WriteReview[]
}
export interface JournalPage {
  entries: JournalEntry[]
  start: number
  total: number
  page: number
  pages: number
  open: number
}
