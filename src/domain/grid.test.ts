import { describe, it, expect } from 'vitest'
import {
  calculate,
  checkGrid,
  checkReview,
  gridIssue,
  gridText,
  orderColumns,
  rowsOf,
  sumColumn,
  type GridColumn,
} from './grid'
import { unzipSync, strFromU8 } from 'fflate'
import { workbook } from '../lib/gridWorkbook'

describe('configurable tables', () => {
  const columns = orderColumns()
  it('uses decimal arithmetic, precedence and row-level rounding', () => {
    expect(calculate('(price + 0,10) * units - discount', columns, { units: '3', price: '0.2' })).toBe(
      '0.9',
    )
    expect(calculate('10 / 8 + 0.005', columns, {})).toBe('1.26')
    expect(sumColumn([{ a: '0.1' }, { a: '0.2' }], 'a')).toBe(0.3)
    expect(() => calculate('units / discount', columns, { units: '1' })).toThrow()
  })
  it('blocks invalid expressions, unsafe keys, forward references and overlong payloads', () => {
    for (const expression of [
      'Math.max(1,2)',
      'units.toString()',
      'units = 2',
      'name',
      '3 ** 2',
      '1;2',
      '(2',
      'units +',
    ]) {
      expect(() => calculate(expression, columns)).toThrow()
    }
    expect(gridIssue([...columns, { key: 'constructor', type: 'text', label: 'Bad' }])).toBeTruthy()
    expect(gridIssue([...columns].reverse())).toBeTruthy()
    expect(() => rowsOf('[{"__proto__":""}]')).toThrow()
    expect(() => gridText(Array.from({ length: 101 }, () => ({})))).toThrow()
  })
  it('rechecks formulas, date and select cells and preserves locked review cells', () => {
    const cols: GridColumn[] = [
      ...columns,
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'status', type: 'select', choices: ['A', 'B'], label: 'Status' },
    ]
    const row = { product: 'Parts', units: '2', price: '2,25', status: 'A' }
    const save = (extra: Record<string, string>) => checkGrid(cols, gridText([{ ...row, ...extra }]))
    expect(rowsOf(save({}))[0].amount).toBe('4.5')
    for (const [k, v] of [
      ['amount', '4'],
      ['units', ''],
      ['status', 'C'],
      ['date', '2025-02-29'],
      ['extra', 'bad'],
    ])
      expect(() => save({ [k]: v })).toThrow()
    expect(() => checkReview(cols, save({}), save({ units: '3' }))).not.toThrow()
    expect(() => checkReview(cols, save({}), save({ price: '3' }))).toThrow()
    expect(() => checkReview(cols, save({}), '')).toThrow()
  })
  it('writes plain spreadsheet values and escapes markup', () => {
    const bytes = workbook(columns, [{ product: '=A1+1 & <example>', price: '4,5' }])
    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml'])
    expect(xml).toContain('=A1+1 &amp; &lt;example&gt;')
    expect(xml).toContain('<v>4.5</v>')
    expect(xml).not.toContain('<f>')
  })
})
