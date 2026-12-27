export interface LookupOption {
  rowValue?: string
  extra?: Record<string, string>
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
  extra?: string[]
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

export function project(option: LookupOption | undefined, column: string) {
  if (!option) return ''
  if (column === '$value') return option.value
  if (column === '$label') return option.label
  return option.extra && Object.hasOwn(option.extra, column) ? option.extra[column] : ''
}

export function fillForms(
  fields: import('./types.ts').FormField[],
  values: import('./types.ts').FormValues,
  options: Record<string, LookupOption[]>,
) {
  const result: Record<string, string> = {}
  for (const field of fields) {
    if (!field.fill) continue
    const { from, column } = field.fill
    const parent = fields.find((f) => f.key === from && f.type === 'lookup')
    const selected = options[parent?.lookupId ?? '']?.find(
      (o) => o.value === String(values[from] ?? '').trim(),
    )
    result[field.key] = project(selected, column)
  }
  return result
}

export interface TableUse {
  kind: 'lookup' | 'write'
  label: string
  missing: string[]
  blocked: boolean
}
