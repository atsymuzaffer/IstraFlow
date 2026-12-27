import { describe, expect, it } from 'vitest'
import { duplicateFields, moveFields, type StudioField } from './studioFields'

function field(key: string): StudioField {
  return { key, draftId: key, label: key, type: 'number', required: false }
}
describe('form studio selection', () => {
  it('moves groups in document order before or after a drop target, without changing the source', () => {
    const fields = ['a', 'b', 'c', 'd', 'e'].map(field)
    const keys = (to: number) =>
      moveFields(fields, ['d', 'b'], to)
        .map((f) => f.key)
        .join('')
    expect(keys(0)).toBe('bdace')
    expect(keys(3)).toBe('acbde')
    expect(keys(5)).toBe('acebd')
    expect(fields.map((f) => f.key).join('')).toBe('abcde')
  })
  it('rebinds internal references, keeps external ones and avoids key reuse', () => {
    const fields: StudioField[] = [
      field('alan5'),
      { ...field('price'), span: 4, newRow: true, reviewIf: { key: 'alan5', operator: 'gte', value: '2' } },
      { ...field('result'), computed: { op: 'formula', expression: 'price + alan5' } },
      { ...field('reason'), requiredIf: { key: 'price', operator: 'gt', value: '3' } },
    ]
    let i = 0
    const copies = duplicateFields(fields, fields.slice(1), () => String(++i))
    expect(copies.map((f) => f.key)).toEqual(['alan6', 'alan7', 'alan8'])
    expect(copies.map((f) => f.draftId)).toEqual(['1', '2', '3'])
    expect(copies[0]).toMatchObject({ span: 4, newRow: true, reviewIf: { key: 'alan5' } })
    expect(copies[1].computed).toEqual({ op: 'formula', expression: 'alan6 + alan5' })
    expect(copies[2].requiredIf?.key).toBe('alan6')
    expect(fields[3].requiredIf?.key).toBe('price')
  })
})
