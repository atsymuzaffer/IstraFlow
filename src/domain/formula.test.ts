import { describe, expect, it } from 'vitest'
import {
  computedFormFieldValue,
  formFieldsOf,
  isRequired,
  normalizeFormData,
  validateFormValues,
  validateWorkflow,
} from './engine'
import { formulaIssue, renameDependencies } from './fields'
import { seededWorkflow, baseState } from './testkit'
import type { FormField } from './types'

function number(key: string, expression?: string): FormField {
  return {
    type: 'number',
    key,
    label: key,
    required: false,
    computed: expression ? { op: 'formula', expression } : undefined,
  }
}

describe('form expressions', () => {
  it('chains totals, ignores stale client calculations and validates requirements against recalculated values', () => {
    const w = seededWorkflow()
    const fields = w.nodes.find((n) => n.type === 'form')!.config.fields
    fields.push(
      number('discount'),
      number('net', 'total - discount'),
      number('gross', 'net * (1 + 20 / 100)'),
    )
    const reason: FormField = {
      key: 'why',
      label: 'Açıklama',
      type: 'text',
      required: false,
      requiredAbove: { key: 'gross', threshold: 12 },
    }
    fields.push(reason)
    const values = { product: 'A', quantity: '3', unitPrice: '3.35', discount: '0.01' }
    const gross = formFieldsOf(w).find((f) => f.key === 'gross')!
    expect(validateWorkflow(w, baseState().roles).filter((i) => i.severity === 'error')).toEqual([])
    expect(computedFormFieldValue(gross, { ...values, net: 0, total: 0 }, fields)).toBe(12.05)
    expect(isRequired(reason, fields, values)).toBe(true)
    expect(validateFormValues(fields, values)).toHaveProperty('why')
    expect(() => normalizeFormData(w, values)).toThrow(/Açıklama/)
    expect(() => normalizeFormData(w, { ...values, gross: 5, why: 'ok' })).toThrow(/uyuşmuyor/)
    expect(normalizeFormData(w, { ...values, why: 'ok' })).toMatchObject({
      total: 10.05,
      net: 10.04,
      gross: 12.05,
    })
    expect(normalizeFormData(w, { ...values, discount: '', why: 'ok' }).gross).toBe(12.06)
  })
  it('blocks missing, cyclic, hidden or invalid references and rejects division by zero', () => {
    const w = seededWorkflow()
    const fields = w.nodes.find((n) => n.type === 'form')!.config.fields
    const hidden = { ...number('other'), visibleIf: { key: 'flag', value: 'yes' } }
    for (const expression of ['other', 'product', 'later', 'gross', 'x.y', '(total', 'total + bad()']) {
      const gross = number('gross', expression)
      expect(formulaIssue([...fields, hidden, gross, number('later')], gross)).toBeTruthy()
    }
    fields.push(number('denominator'), number('average', 'total / denominator'))
    const values = { product: 'A', quantity: '1', unitPrice: '5', denominator: '0' }
    expect(validateFormValues(fields, values)).toHaveProperty('average')
    expect(() => normalizeFormData(w, values)).toThrow(/average/)
    expect(normalizeFormData(w, { ...values, denominator: '3' }).average).toBe(1.67)
  })
  it('renames complete identifiers without changing overlapping keys', () => {
    const field = number('gross', 'net + net2 + net')
    expect(renameDependencies(field, 'net', 'araToplam').computed).toMatchObject({
      expression: 'araToplam + net2 + araToplam',
    })
  })
})
