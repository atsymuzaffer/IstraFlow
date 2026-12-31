import { useState } from 'react'
import {
  type LucideIcon,
  ScanLine, FileUp, Signature,
  ListTree,
  Shapes,
  ChevronRight,
  Type,
  TextCursorInput,
  AlignLeft,
  Hash,
  CalendarDays,
  CalendarRange,
  Clock,
  Mail,
  Phone,
  Link,
  CircleDot,
  SquareCheck,
  ListFilter,
  ListChecks,
  Database,
  TableRowsSplit,
  Table2,
  Search,
  Tags,
  Columns3,
  ToggleLeft,
  Star,
  SlidersHorizontal,
  ListPlus,
} from 'lucide-react'
import type { StudioTool } from './studioFields'
import { fieldGroups } from '../../domain/layout'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import type { StudioField } from './studioFields'

const toolsByGroup: Record<string, Partial<Record<StudioTool, LucideIcon>>> = {
  'Metin ve iletişim': {
    text: Type,
    textarea: AlignLeft,
    masked: TextCursorInput,
    email: Mail,
    tel: Phone,
    url: Link,
  },
  'Sayı ve puan': { number: Hash, stepper: ListPlus, range: SlidersHorizontal, rating: Star },
  'Tarih ve saat': { date: CalendarDays, dateRange: CalendarRange, time: Clock },
  'Seçim ve onay': {
    checkbox: SquareCheck,
    switch: ToggleLeft,
    radio: CircleDot,
    buttons: Columns3,
    select: ListFilter,
    search: Search,
    multi: ListChecks,
    tags: Tags,
  },
  'Saha ve belge': { scan: ScanLine, attachment: FileUp, signature: Signature },
  'Veri ve tablolar': { lookup: Database, lines: TableRowsSplit, grid: Table2 },
}

export function StudioPalette({
  tools,
  fields,
  selected,
  choose,
  add,
}: {
  tools: Record<StudioTool, string>
  fields: StudioField[]
  selected: StudioField[]
  choose: (id: string, toggle: boolean, range: boolean) => void
  add: (type: StudioTool) => void
}) {
  const [outline, show] = useState(false)
  const [search, filter] = useState('')
  const [collapsed, collapse] = useState<string[]>([])
  const query = search.trim().toLocaleLowerCase('tr')
  const matches = (text: string) => text.toLocaleLowerCase('tr').includes(query)
  const available = Object.entries(toolsByGroup)
    .map(([name, icons]) => ({
      name,
      items: (Object.keys(icons) as StudioTool[])
        .filter((type) => matches(tools[type]))
        .map((type) => ({ type, Icon: icons[type]! })),
    }))
    .filter((group) => group.items.length)
  const groups = fieldGroups(fields.filter((f) => matches([f.key, f.label, f.tab, f.section].join(' '))))
  return (
    <aside
      aria-label="Form araçları"
      className="flex max-h-72 min-w-0 flex-col gap-2 lg:sticky lg:top-0 lg:max-h-[max(14rem,calc(100dvh-17rem))]"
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
        className={inputClass() + ' shrink-0'}
        value={search}
        onChange={(e) => filter(e.target.value)}
      />
      {outline ? (
        <div className="space-y-3 overflow-auto">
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
                    document.getElementById('studio-field-' + f.draftId)?.scrollIntoView({ block: 'nearest' })
                  }}
                >
                  {f.label || f.key}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div key={query} className="space-y-2 overflow-auto">
          {!available.length && <p className="text-xs text-(--fg-2)">Eşleşen araç yok.</p>}
          {available.map(({ name, items }) => {
            const closed = !query && collapsed.includes(name)
            return (
              <section key={name} className="space-y-1">
                {query ? (
                  <h3 className="text-xs font-medium text-(--fg-2)">{name}</h3>
                ) : (
                  <button
                    type="button"
                    aria-expanded={!closed}
                    className="flex min-h-8 w-full items-center gap-1 rounded-md px-1 text-xs font-medium text-(--fg-2) hover:bg-(--surface) hover:text-(--fg-1)"
                    onClick={() =>
                      collapse(closed ? collapsed.filter((v) => v !== name) : [...collapsed, name])
                    }
                  >
                    <ChevronRight size={14} aria-hidden className={closed ? '' : 'rotate-90'} />
                    {name}
                    <span className="ml-auto px-1 tabular-nums" aria-hidden>
                      {items.length}
                    </span>
                  </button>
                )}
                {!closed && (
                  <div className="flex flex-wrap gap-1 lg:flex-col">
                    {items.map(({ type, Icon }) => (
                      <button
                        key={type}
                        type="button"
                        draggable
                        className="flex min-h-8 cursor-grab items-center gap-2 rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-left hover:border-(--border-hover)"
                        onDragStart={(e) => e.dataTransfer.setData('application/istra-type', type)}
                        onClick={() => add(type)}
                      >
                        <Icon size={14} className="shrink-0 text-(--fg-2)" aria-hidden />
                        {tools[type]}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </aside>
  )
}
