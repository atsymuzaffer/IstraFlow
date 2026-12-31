import type { FormField, FormFieldType } from './types.ts'

export const widgets = ['scan','attachment','signature','switch', 'buttons', 'tags', 'search', 'range', 'rating', 'stepper'] as const
export type Widget = (typeof widgets)[number]
export const widgetTypes: Record<Widget, FormFieldType> = {
  scan: 'text',
  attachment: 'textarea',
  signature: 'textarea',
  switch: 'checkbox',
  buttons: 'radio',
  tags: 'multi',
  search: 'select',
  range: 'number',
  rating: 'number',
  stepper: 'number',
}
export function supportsWidget(type: string, widget: unknown): widget is Widget {
  return (
    typeof widget === 'string' &&
    Object.hasOwn(widgetTypes, widget) &&
    (widgetTypes[widget as Widget] === type || (widget === 'search' && type === 'lookup'))
  )
}

export function widgetIssue(field: FormField) {
  if (field.widget === undefined) return
  if (
    !supportsWidget(field.type, field.widget) ||
    field.mask ||
    field.computed ||
    field.fill ||
    (field.money && (field.widget === 'rating' || field.widget === 'range'))
  )
    return 'Bu görünüm için uygun bir giriş alanı seçin.'
}

export function numericWidgetIssue(field: FormField, value: number) {
  if (field.widget === 'rating' && (!Number.isInteger(value) || value < 1 || value > 5))
    return field.label + ' için 1 ile 5 arasında bir puan seçin.'
  if (field.widget === 'range' && (!Number.isInteger(value) || value < 0 || value > 100))
    return field.label + ' için 0 ile 100 arasında bir tam sayı girin.'
}
