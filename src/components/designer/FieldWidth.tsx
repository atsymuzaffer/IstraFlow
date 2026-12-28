import { useRef, type PointerEvent } from 'react'
import { ChevronsLeftRight } from 'lucide-react'
import { fieldSpan } from '../../domain/layout'
import type { FormField } from '../../domain/types'
import { inputClass } from '../ui/controls'

const clamp = (value: number) => Math.max(3, Math.min(12, value))
const widths = Array.from({ length: 10 }, (_, i) => i + 3)
const labels: Record<number, string> = {
  3: 'Çeyrek',
  4: 'Üçte bir',
  6: 'Yarım',
  8: 'Üçte iki',
  9: 'Dörtte üç',
  12: 'Tam',
}
function title(width: number) {
  return width + ' / 12' + (labels[width] ? ' — ' + labels[width] : '')
}

export function WidthControl({
  fields,
  patch,
}: {
  fields: FormField[]
  patch: (p: Partial<FormField>) => void
}) {
  const values = new Set(fields.map((f) => fieldSpan(f)))
  return (
    <div className="grid gap-2 text-xs text-(--fg-2)">
      <label className="grid gap-1">
        Alan genişliği
        <select
          className={inputClass()}
          aria-label="Alan genişliği"
          value={values.size === 1 ? fieldSpan(fields[0]) : ''}
          onChange={(e) => patch({ span: Number(e.target.value), half: undefined })}
        >
          {values.size > 1 && (
            <option value="" disabled>
              Farklı genişlikler
            </option>
          )}
          {widths.map((n) => (
            <option key={n} value={n}>
              {title(n)}
            </option>
          ))}
        </select>
      </label>
      <div role="group" aria-label="Hızlı genişlik" className="grid grid-cols-4 gap-1">
        {[3, 4, 6, 12].map((n) => (
          <button
            key={n}
            type="button"
            className="grid min-h-8 place-items-center rounded-md border border-(--border) text-xs hover:border-(--border-hover) aria-pressed:border-(--accent) aria-pressed:bg-(--surface) aria-pressed:text-(--fg-1)"
            aria-pressed={values.size === 1 && values.has(n)}
            onClick={() => patch({ span: n, half: undefined })}
          >
            {labels[n]}
          </button>
        ))}
      </div>
      <label className="flex min-h-8 items-center gap-2">
        <input
          type="checkbox"
          className="accent-(--accent)"
          ref={(node) => {
            if (node) node.indeterminate = fields.some((f) => f.newRow) && !fields.every((f) => f.newRow)
          }}
          checked={fields.every((f) => f.newRow)}
          onChange={(e) => patch({ newRow: e.target.checked })}
        />
        Yeni satırda başlat
      </label>
      <div className="grid grid-cols-2 gap-2">
        {(['tabletSpan', 'phoneSpan'] as const).map((key) => {
          const mixed = fields.some((f) => f[key] !== fields[0][key])
          const phone = key === 'phoneSpan'
          return (
            <label key={key} className="grid min-w-0 gap-1">
              {phone ? 'Telefon genişliği' : 'Tablet genişliği'}
              <select
                className={inputClass()}
                value={mixed ? 'mixed' : (fields[0][key] ?? '')}
                onChange={(e) => patch({ [key]: Number(e.target.value) || undefined })}
              >
                {mixed && (
                  <option value="mixed" disabled>
                    Farklı
                  </option>
                )}
                <option value="">{phone ? 'Tam (otomatik)' : 'Alanla aynı'}</option>
                {(phone ? [6, 12] : widths).map((span) => (
                  <option key={span} value={span}>
                    {span} / 12
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
      <label className="flex min-h-8 items-center gap-2">
        <input
          type="checkbox"
          className="accent-(--accent)"
          checked={fields.every((f) => f.framed)}
          ref={(node) => {
            if (node) node.indeterminate = fields.some((f) => f.framed) && !fields.every((f) => f.framed)
          }}
          onChange={(e) => patch({ framed: e.target.checked })}
        />
        Kart içinde göster
      </label>
    </div>
  )
}

export function ResizeHandle({
  width,
  preview,
  apply,
}: {
  width: number
  preview: (value?: number) => void
  apply: (value: number) => void
}) {
  const drag = useRef<{ pointer: number; start: number; step: number; initial: number } | undefined>(
    undefined,
  )
  function position(e: PointerEvent) {
    const data = drag.current
    if (data && data.pointer === e.pointerId)
      return clamp(data.initial + Math.round((e.clientX - data.start) / data.step))
  }
  function cancel() {
    drag.current = undefined
    preview()
  }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Alan genişliğini ayarla"
      aria-valuemin={3}
      aria-valuemax={12}
      aria-valuenow={width}
      aria-valuetext={title(width)}
      title="Genişliği sürükleyerek veya ok tuşlarıyla ayarlayın"
      className="form-resize absolute inset-y-0 right-0 flex w-8 cursor-ew-resize touch-none items-center justify-center rounded-md text-(--fg-2) select-none hover:text-(--fg-1)"
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return
        const grid = e.currentTarget.closest('.form-tracks')
        if (!grid) return
        e.preventDefault()
        e.currentTarget.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        const step = (grid.getBoundingClientRect().width + parseFloat(getComputedStyle(grid).columnGap)) / 12
        drag.current = { pointer: e.pointerId, start: e.clientX, initial: width, step }
        preview(width)
      }}
      onPointerMove={(e) => {
        const n = position(e)
        if (n !== undefined) preview(n)
      }}
      onPointerUp={(e) => {
        const n = position(e)
        if (n !== undefined && n !== drag.current?.initial) apply(n)
        cancel()
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && drag.current) {
          e.stopPropagation()
          cancel()
          return
        }
        const keys: Record<string, number> = {
          ArrowLeft: width - 1,
          ArrowDown: width - 1,
          ArrowRight: width + 1,
          ArrowUp: width + 1,
          Home: 3,
          End: 12,
        }
        if (Object.hasOwn(keys, e.key)) {
          e.preventDefault()
          e.stopPropagation()
          const next = clamp(keys[e.key])
          if (next !== width && !drag.current) apply(next)
        }
      }}
    >
      <ChevronsLeftRight size={16} aria-hidden="true" />
    </div>
  )
}
