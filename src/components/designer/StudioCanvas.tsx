import { useState, type DragEvent } from 'react'
import { GripVertical } from 'lucide-react'
import type { StudioTool } from './studioFields'
import { RowTemplates } from './RowTemplates'
import { fieldSpan } from '../../domain/layout'
import { FormLayout } from '../requests/FormLayout'
import { ResizeHandle } from './FieldWidth'
import type { StudioField } from './studioFields'
import type { useStudioFields } from './useStudioFields'

export function StudioCanvas({
  fields,
  tools,
  studio,
}: {
  fields: StudioField[]
  tools: Record<StudioTool, string>
  studio: ReturnType<typeof useStudioFields>
}) {
  const { selected, choose, patch, drop, slot, indicate } = studio
  const [width, scale] = useState<number>()
  const [multi, toggle] = useState(false)
  function insertionPoint(e: DragEvent<HTMLButtonElement>, index: number) {
    const rect = e.currentTarget.getBoundingClientRect()
    return (
      index +
      Number(
        fieldSpan(fields[index]) < 12
          ? e.clientX >= rect.left + rect.width / 2
          : e.clientY >= rect.top + rect.height / 2,
      )
    )
  }
  return (
    <div
      className="min-h-80 min-w-0 space-y-3 rounded-lg border border-(--border) bg-(--bg) p-4"
      onDragOver={(e) => {
        e.preventDefault()
        indicate(fields.length)
      }}
      onDrop={(e) => drop(e, fields.length)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-(--fg-2)">
        <span>
          {selected.length} / {fields.length} alan seçili
        </span>
        <label className="flex items-center gap-2" title="Ctrl ile tek tek, Shift ile aralık seçin">
          <input
            type="checkbox"
            checked={multi}
            onChange={(e) => toggle(e.target.checked)}
            className="accent-(--accent)"
          />
          Birden fazla seç
        </label>
      </div>
      <RowTemplates studio={studio} />
      <div className="grid grid-cols-12 gap-3" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <div
            key={i}
            className={'h-1 rounded-sm ' + (width && i < width ? 'bg-(--accent)' : 'bg-(--border)')}
          />
        ))}
      </div>
      <FormLayout
        editor
        fields={fields}
        identity={(f) => f.draftId}
        spanOf={(f) => (selected.includes(f) && width !== undefined ? width : fieldSpan(f))}
      >
        {(f, i) => {
          const active = selected.includes(f)
          const span = active ? (width ?? fieldSpan(f)) : fieldSpan(f)
          const cut = studio.clip?.mode === 'cut' && studio.clip.ids.includes(f.draftId)
          return (
            <div className="relative">
              <button
                type="button"
                id={'studio-field-' + f.draftId}
                className={
                  'data-before:shadow-[inset_0_2px_0_var(--accent)] data-after:shadow-[inset_0_-2px_0_var(--accent)] w-full cursor-grab rounded-md border border-(--border) bg-(--surface) py-3 pl-2.5 pr-3 text-left hover:border-(--border-hover) aria-pressed:border-(--accent) aria-pressed:pr-8 ' +
                  (cut ? 'border-dashed opacity-60' : '')
                }
                draggable
                aria-pressed={active}
                title={f.label + ' / @' + f.key + ' — ' + span + ' / 12'}
                onDragStart={(e) => e.dataTransfer.setData('application/istra-field', f.draftId)}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  indicate(insertionPoint(e, i))
                }}
                onDrop={(e) => drop(e, insertionPoint(e, i))}
                data-before={slot === i || undefined}
                data-after={(i === fields.length - 1 && slot === fields.length) || undefined}
                onClick={(e) => choose(f.draftId, multi || e.ctrlKey || e.metaKey, e.shiftKey)}
              >
                <span className="flex items-center gap-1.5">
                  <GripVertical size={14} className="shrink-0 text-(--fg-2)" />
                  <b className="truncate">
                    {f.label}
                    {f.required ? ' *' : ''}
                  </b>
                </span>
                <span className="mt-1 flex items-center gap-1 text-xs text-(--fg-2)">
                  <span className="mr-auto truncate">
                    {f.mask ? 'Maskeli giriş' : tools[f.widget ?? f.type]} / @{f.key}
                    {f.dateFrom ? ' / @' + f.dateFrom : ''}
                    {f.fill ? ' / SQL' : ''}
                    {f.framed ? ' / Kart' : ''}
                    {f.visibleIf || f.requiredIf || f.requiredAbove || f.reviewIf ? ' / Koşullu' : ''}
                  </span>
                  <span className="shrink-0 tabular-nums">{span}/12</span>
                </span>
              </button>
              {active && (
                <ResizeHandle
                  width={span}
                  preview={scale}
                  apply={(span) => patch({ span, half: undefined })}
                />
              )}
            </div>
          )
        }}
      </FormLayout>
      <p className="rounded-md border border-dashed border-(--border) p-3 text-center text-xs text-(--fg-2)">
        Alanı buraya sürükleyin veya araç kutusundan seçin.
      </p>
    </div>
  )
}
