import { describe, it, expect } from 'vitest'
import { ambiguousEnglish, decisionCaptions, translatedFields } from './captions'
import type { ApprovalConfig, FormField } from './types'

describe('localized workflow presentation', () => {
  it('keeps field identifiers, choice values, event definitions and nested columns intact', () => {
    const fields: FormField[] = [
      {
        key: 'color',
        type: 'select',
        label: 'Renk',
        labelEn: 'Color',
        help: 'Yardım',
        helpEn: 'Help',
        placeholderEn: 'Choose',
        choices: ['Kırmızı'],
        required: true,
        events: [{ when: 'button', action: 'clear', caption: 'Temizle', captionEn: 'Clear' }],
      },
      {
        key: 'list',
        type: 'grid',
        label: 'Ürünler',
        labelEn: ' ',
        required: false,
        grid: [
          {
            key: 'parts',
            label: 'Parça',
            labelEn: 'Parts',
            type: 'detail',
            children: [{ key: 'n', type: 'number', label: 'Adet', labelEn: 'Units' }],
          },
        ],
      },
    ]
    const original = structuredClone(fields)
    const en = translatedFields(fields, true)
    expect(en[0]).toMatchObject({
      label: 'Color',
      key: 'color',
      help: 'Help',
      placeholder: 'Choose',
      choices: ['Kırmızı'],
      events: [{ caption: 'Clear', action: 'clear' }],
    })
    expect(en[1].label).toBe('Ürünler')
    expect(en[1].grid?.[0]).toMatchObject({ label: 'Parts', children: [{ key: 'n', label: 'Units' }] })
    expect(translatedFields(fields, false)).toEqual(original)
  })
  it('keeps approval codes and role checks and does not enable a return action from a translation', () => {
    const c: ApprovalConfig = {
      role: 'Manager',
      approveEn: 'Accept',
      returnEn: 'Send back',
      actions: [
        {
          code: 'custom',
          label: 'Gönder',
          labelEn: 'Dispatch',
          requiredRole: 'Finance',
          reason: true,
          required: ['subject'],
        },
      ],
    }
    const en = decisionCaptions(c, true)
    expect(en).toMatchObject({
      approve: 'Accept',
      reject: 'Reject',
      back: undefined,
      actions: [{ ...c.actions![0], label: 'Dispatch' }],
    })
    expect(decisionCaptions(c, false).actions![0].label).toBe('Gönder')
    expect(decisionCaptions({ ...c, returnLabel: 'İade' }, true).back).toBe('Send back')
    expect(ambiguousEnglish(c)).toBe(false)
    expect(ambiguousEnglish({ ...c, rejectEn: ' dispatch ' })).toBe(true)
    expect(ambiguousEnglish({ ...c, approveEn: 'Reject' })).toBe(true)
  })
})
