import { describe, expect, it } from 'vitest'
import type { FormField } from './types'
import { fieldGroups, fieldSpan } from './layout'
import { validateFormValues } from './engine'

const base: FormField = { key: 'name', label: 'Ad', type: 'text', required: false }
describe('form layout', () => {
  it('reads old half widths and preserves the legacy detail fallback only without an explicit span', () => {
    expect(fieldSpan(base)).toBe(12)
    expect(fieldSpan(base, true)).toBe(6)
    expect(fieldSpan({ ...base, type: 'grid' }, true)).toBe(12)
    expect(fieldSpan({ ...base, half: true })).toBe(6)
    expect(fieldSpan({ ...base, half: true, span: 5 })).toBe(5)
    expect(fieldSpan({ ...base, span: 2 })).toBe(12)
    expect(fieldSpan({ ...base, span: 5.5 })).toBe(12)
  })
  it('keeps section runs and pages in original dependency order', () => {
    const fields = [
      { ...base, section: ' A ' },
      { ...base, section: 'A', newRow: true },
      { ...base, section: 'B' },
      { ...base, section: 'A' },
      { ...base, tab: 'B', section: 'A' },
    ]
    const groups = fieldGroups(fields)
    expect(groups.map((g) => [g.tab, g.section, g.start, g.items.length])).toEqual([
      ['Genel', 'A', 0, 2],
      ['Genel', 'B', 2, 1],
      ['Genel', 'A', 3, 1],
      ['B', 'A', 4, 1],
    ])
    expect(groups.flatMap((g) => g.items)).toEqual(fields)
  })
  it('requires only visible fields matching the selected condition', () => {
    const fields: FormField[] = [
      { ...base, key: 'count', type: 'number' },
      { ...base, key: 'checked', type: 'checkbox' },
      {
        ...base,
        requiredIf: { key: 'count', operator: 'gte', value: '3' },
        visibleIf: { key: 'checked', value: 'yes' },
      },
    ]
    expect(validateFormValues(fields, { count: '4' })).toEqual({})
    expect(validateFormValues(fields, { count: '2', checked: 'yes' })).toEqual({})
    expect(validateFormValues(fields, { count: '3', checked: 'yes' })).toHaveProperty('name')
    expect(validateFormValues(fields, { count: '3', checked: 'yes', name: 'Ada' })).toEqual({})
  })
})
