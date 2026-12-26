export interface LookupOption {
  value: string
  label: string
}
export interface Column {
  name: string
  type: string
}
export interface DataConnection {
  id: string
  driver: string
  tables: string[]
  writable: string[]
}
export interface LookupFilter {
  column: string
  operator: 'eq' | 'ne' | 'gt' | 'lt' | 'contains' | 'user' | 'branch' | 'department' | 'selection'
  value: string
}
export interface Lookup {
  name: string
  connection: string
  table: string
  join?: { table: string; local: string; foreign: string }
  valueColumn: string
  labelColumn: string
  filters: LookupFilter[]
  descending: boolean
  limit: number
}
export type SavedLookup = Lookup & { id: string }
