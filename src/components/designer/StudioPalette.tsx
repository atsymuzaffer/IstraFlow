import { useState } from 'react'
import { GripVertical, ListTree, Shapes } from 'lucide-react'
import type { FormFieldType } from '../../domain/types'
import { fieldGroups } from '../../domain/layout'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import type { StudioField } from './studioFields'

export function StudioPalette({
  tools,
  fields,
  selected,
  choose,
  add,
}: {
  tools: Record<FormFieldType, string>
  fields: StudioField[]
  selected: StudioField[]
  choose: (id: string, toggle: boolean, range: boolean) => void
  add: (type: FormFieldType) => void
}) {
  const [outline, show] = useState(false)
  const [search, filter] = useState('')
  const matches = (text: string) =>
    text.toLocaleLowerCase('tr').includes(search.trim().toLocaleLowerCase('tr'))
  const available = (Object.keys(tools) as FormFieldType[]).filter((type) => matches(tools[type]))
  const groups = fieldGroups(fields.filter((f) => matches([f.key, f.label, f.tab, f.section].join(' '))))
  return (
    <aside
      aria-label="Form araçları"
      className="min-w-0 space-y-2 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-17rem)] lg:overflow-auto"
    >
      <div className="flex gap-1">
        <Button
          size="sm"
          aria-label="Araç kutusu"
          title="Araç kutusu"
          variant={outline ? 'ghost' : 'secondary'}
          aria-pressed={!outline}
          onClick={() => {
            filter('')
            show(false)
          }}
        >
          <Shapes size={14} />
          Araçlar
        </Button>
        <Button
          size="sm"
          aria-label="Nesne ağacı"
          title="Nesne ağacı"
          variant={outline ? 'secondary' : 'ghost'}
          aria-pressed={outline}
          onClick={() => {
            filter('')
            show(true)
          }}
        >
          <ListTree size={14} />
          Alanlar
        </Button>
      </div>
      <input
        type="search"
        aria-label={outline ? 'Alan ara' : 'Araç ara'}
        placeholder={outline ? 'Alan ara' : 'Araç ara'}
        className={inputClass()}
        value={search}
        onChange={(e) => filter(e.target.value)}
      />
      {outline ? (
        <div className="space-y-3">
          {!groups.length && <p className="text-xs text-(--fg-2)">Eşleşen alan yok.</p>}
          {groups.map((group, i) => (
            <div key={i}>
              <p className="mb-1 break-words text-xs font-medium text-(--fg-2)">
                {group.tab}
                {group.section && ' / ' + group.section}
              </p>
              {group.items.map((f) => (
                <button
                  key={f.draftId}
                  type="button"
                  aria-pressed={selected.includes(f)}
                  title={f.label}
                  className="block h-8 w-full truncate rounded-md border-l-2 border-transparent px-2 text-left hover:bg-(--surface) aria-pressed:border-(--accent) aria-pressed:bg-(--surface)"
                  onClick={(e) => {
                    choose(f.draftId, e.ctrlKey || e.metaKey, e.shiftKey)
                    document
                      .getElementById('studio-field-' + f.draftId)
                      ?.scrollIntoView({ block: 'nearest' })
                  }}
                >
                  {f.label || f.key}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1 lg:flex-col">
          {!available.length && <p className="text-xs text-(--fg-2)">Eşleşen araç yok.</p>}
          {available.map((type) => (
            <button
              key={type}
              type="button"
              draggable
              className="flex min-h-8 cursor-grab items-center gap-2 rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-left hover:border-(--border-hover)"
              onDragStart={(e) => e.dataTransfer.setData('application/istra-type', type)}
              onClick={() => add(type)}
            >
              <GripVertical size={14} className="text-(--fg-2)" />
              {tools[type]}
            </button>
          ))}
        </div>
      )}
    </aside>
  )
}
