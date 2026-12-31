import type { FormField, FormFieldType } from '../../domain/types'
import { supportsWidget, widgets, type Widget } from '../../domain/widgets'
import { FIELD_TYPES } from '../../domain/fields'
import { inputClass } from '../ui/controls'
import type { StudioTool } from './studioFields'

export function WidgetOptions({
  field,
  patch,
  tools,
  changeType,
}: {
  field: FormField
  patch: (p: Partial<FormField>) => void
  tools: Record<StudioTool, string>
  changeType: (type: FormFieldType) => void
}) {
  const choices = widgets.filter((w) => supportsWidget(field.type, w))
  const label = 'grid gap-1 text-xs text-(--fg-2)'
  return (
    <>
      <label className={label}>
        Alan türü
        <select
          className={inputClass()}
          value={field.type}
          onChange={(e) => changeType(e.target.value as FormFieldType)}
        >
          {FIELD_TYPES.map((type) => (
            <option key={type} value={type}>
              {tools[type]}
            </option>
          ))}
        </select>
      </label>
      {choices.length > 0 && !field.computed && !field.fill && (
        <label className={label}>
          Giriş görünümü
          <select
            className={inputClass()}
            value={field.widget ?? ''}
            onChange={(e) => {
              const widget = e.target.value as Widget
              patch({
                widget: widget || undefined,
                mask: widget ? undefined : field.mask,
                money: widget === 'range' || widget === 'rating' ? undefined : field.money,
              })
            }}
          >
            <option value="">Standart</option>
            {choices.map((w) => (
              <option value={w} key={w}>
                {tools[w]}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )
}
