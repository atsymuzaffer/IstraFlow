import type { FormField } from './types.ts'

export const FIELD_TYPES = [
  'text', 'number', 'textarea', 'date', 'time', 'email', 'tel', 'checkbox', 'select', 'lookup',
] as const

/** Shared browser and server checks for the non-numeric form controls. */
export function inputIssue(field: FormField, value: string) {
  if (!value) return field.required ? `${field.label} zorunludur.` : undefined
  const invalid = `${field.label} için geçerli bir değer girin.`
  switch (field.type) {
    case 'date': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return invalid
      const date = new Date(value)
      if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value)) return invalid
      break
    }
    case 'time':
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return invalid
      break
    case 'email':
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return invalid
      break
    case 'tel':
      if (!/^\+?[\d ()-]{7,24}$/.test(value) || value.replace(/\D/g, '').length < 7) return invalid
      break
    case 'select':
      if (!field.choices?.includes(value)) return invalid
      break
    case 'checkbox':
      if (value !== 'yes') return invalid
  }
}
