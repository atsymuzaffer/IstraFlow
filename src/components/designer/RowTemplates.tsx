import { useState } from 'react'
import { ChevronRight, Columns3, Plus } from 'lucide-react'
import { Button } from '../ui/Button'
import type { useStudioFields } from './useStudioFields'

const templates = [[12], [6, 6], [4, 8], [8, 4], [4, 4, 4], [3, 6, 3], [3, 3, 3, 3]]

export function RowTemplates({ studio }: { studio: ReturnType<typeof useStudioFields> }) {
  const [widths, pick] = useState(templates[1])
  const valid = studio.canArrange(widths)
  return (
    <details className="group/row rounded-lg border border-(--border) bg-(--bg-sidebar) text-xs">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 px-3 font-medium">
        <Columns3 size={15} aria-hidden />
        Satır şablonları
        <span className="ml-auto text-(--fg-2)">12 sütun</span>
        <ChevronRight size={14} className="group-open/row:rotate-90" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-(--border) p-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Satır düzeni">
          {templates.map((row) => (
            <button
              key={row.join('-')}
              type="button"
              aria-pressed={widths === row}
              onClick={() => pick(row)}
              aria-label={row.join(' + ') + ' sütun'}
              className="flex min-h-9 min-w-20 flex-1 items-stretch gap-1 rounded-md border border-(--border) p-1.5 text-(--fg-2) hover:border-(--border-hover) aria-pressed:border-(--accent) aria-pressed:text-(--fg-1)"
            >
              {row.map((width, i) => (
                <span
                  key={i}
                  style={{ flex: width }}
                  className="grid place-items-center rounded-sm bg-(--surface) text-[11px] tabular-nums"
                >
                  {width}
                </span>
              ))}
            </button>
          ))}
        </div>
        <p className="text-(--fg-2)">
          {valid
            ? 'Seçili alanlar sırayla bu satıra yerleşir.'
            : 'Yeni bir satır ekleyin veya aynı bölümde art arda ' + widths.length + ' alan seçin.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => studio.arrange(widths, true)}>
            <Plus size={14} />
            Yeni satır ekle
          </Button>
          <Button disabled={!valid} onClick={() => studio.arrange(widths, false)}>
            Seçime uygula
          </Button>
        </div>
      </div>
    </details>
  )
}
