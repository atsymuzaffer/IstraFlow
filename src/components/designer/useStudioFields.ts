import { useRef, useState, type KeyboardEvent, type DragEvent } from 'react'
import type { FormFieldType } from '../../domain/types'
import { phoneMask } from '../../domain/structuredInput'
import { renameDependencies } from '../../domain/fields'
import { widgetTypes, type Widget } from '../../domain/widgets'
import { fieldGroups } from '../../domain/layout'
import { orderColumns } from '../../domain/grid'
import { duplicateFields, moveFields, type StudioTool, type StudioField as Field } from './studioFields'

interface Snapshot {
  fields: Field[]
  ids: string[]
}
type Clip = { mode: 'copy'; items: Field[] } | { mode: 'cut'; ids: string[] }

export function useStudioFields(
  fields: Field[],
  update: (fields: Field[]) => void,
  tools: Record<StudioTool, string>,
) {
  const [ids, select] = useState<string[]>([])
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])
  const [clip, setClip] = useState<Clip>()
  const [notice, notify] = useState('')
  const [slot, indicate] = useState<number>()
  const serial = useRef(0)
  function nextId() {
    let id: string
    do {
      id = 'studio-' + ++serial.current
    } while (fields.some((f) => f.draftId === id))
    return id
  }
  const matches = fields.filter((f) => ids.includes(f.draftId))
  const selected = matches.length ? matches : fields.slice(0, 1)
  const active = selected.map((f) => f.draftId)
  const field = selected[0]
  const first = fields.indexOf(field)
  const last = fields.indexOf(selected.at(-1)!)
  const snapshot = { fields, ids: active }
  function change(next: Field[], focus = active) {
    if (next.length > 100) {
      notify('En fazla 100 alan ekleyebilirsiniz.')
      return
    }
    if (next.length === fields.length && next.every((item, i) => item === fields[i])) return
    setFuture([])
    setPast([...past.slice(-39), snapshot])
    notify('')
    update(next)
    select(focus)
  }
  function restore(redo: boolean) {
    const target = (redo ? future : past).at(-1)
    if (!target) return
    setFuture(redo ? future.slice(0, -1) : [...future, snapshot])
    setPast(redo ? [...past, snapshot] : past.slice(0, -1))
    update(target.fields)
    select(target.ids)
    notify('')
    if (clip?.mode === 'cut') setClip(undefined)
  }
  function choose(id: string, toggle = false, range = false) {
    notify('')
    if (range && first !== -1) {
      const end = fields.findIndex((f) => f.draftId === id)
      select(fields.slice(Math.min(first, end), Math.max(first, end) + 1).map((f) => f.draftId))
    } else if (toggle) {
      if (!active.includes(id)) select([...active, id])
      else if (active.length > 1) select(active.filter((key) => key !== id))
    } else select([id])
  }
  function patch(p: Partial<Field>) {
    change(
      fields.map((f) => {
        if (selected.includes(f)) {
          const next = { ...f, ...p }
          if (next.computed || next.fill) next.widget = undefined
          return next
        }
        if (p.key === undefined || !field.key) return f
        return renameDependencies(f, field.key, p.key)
      }),
    )
  }
  function createFields() {
    let num = fields.length + 1
    return (type: FormFieldType, label: string): Field => {
      while (fields.some((f) => f.key.trim().toLowerCase() === 'alan' + num)) num++
      return { type, required: false, label, key: 'alan' + num++, draftId: nextId() }
    }
  }
  function canArrange(widths: number[]) {
    return (
      selected.length === widths.length &&
      last - first + 1 === widths.length &&
      fieldGroups(selected).length === 1
    )
  }
  function arrange(widths: number[], insert: boolean) {
    if (!insert && !canArrange(widths)) return
    const create = createFields()
    const items = widths.map((span, index) => {
      const item = insert
        ? { ...create('text', 'Metin ' + (index + 1)), tab: field?.tab, section: field?.section }
        : selected[index]
      return { ...item, span, half: undefined, newRow: index === 0 }
    })
    const next = [...fields]
    next.splice(insert ? last + 1 : first, insert ? 0 : widths.length, ...items)
    change(
      next,
      items.map((item) => item.draftId),
    )
  }
  function changeType(type: FormFieldType) {
    if (!field || field.type === type || selected.length !== 1) return
    if (
      (field.computed ||
        field.fill ||
        field.mask ||
        field.choices?.length ||
        field.grid ||
        field.lookupId ||
        field.dateFrom) &&
      !window.confirm('Alana özgü seçenekler ve veri ayarları kaldırılacak. Devam edilsin mi?')
    )
      return
    patch({
      type,
      widget: undefined,
      grid: type === 'grid' ? orderColumns() : undefined,
      choices: undefined,
      lookupId: undefined,
      dateFrom: undefined,
      mask: undefined,
      money: undefined,
      computed: undefined,
      fill: undefined,
      tools: undefined,
    })
  }
  function add(tool: StudioTool, at = fields.length) {
    const create = createFields()
    let items: Field[]
    if (tool === 'dateRange') {
      const start = { ...create('date', 'Başlangıç tarihi'), span: 6, newRow: true }
      const end = { ...create('date', 'Bitiş tarihi'), span: 6, dateFrom: start.key }
      items = [start, end]
    } else if (tool === 'masked') {
      items = [{ ...create('text', 'Telefon numarası'), mask: phoneMask }]
    } else if (Object.hasOwn(widgetTypes, tool)) {
      const widget = tool as Widget
      const type = widgetTypes[widget]
      const choices = ['radio', 'multi', 'select'].includes(type)
        ? ['Seçenek 1', 'Seçenek 2', 'Seçenek 3']
        : undefined
      items = [{ ...create(type, tools[tool]), widget, choices }]
    } else {
      items = [
        { ...create(tool as FormFieldType, tools[tool]), grid: tool === 'grid' ? orderColumns() : undefined },
      ]
    }
    const next = [...fields]
    next.splice(at, 0, ...items)
    change(
      next,
      items.map((f) => f.draftId),
    )
  }
  function remove() {
    const next = fields.filter((f) => !selected.includes(f))
    change(
      next,
      next
        .slice(Math.min(first, Math.max(0, next.length - 1)))
        .slice(0, 1)
        .map((f) => f.draftId),
    )
    if (clip?.mode === 'cut' && clip.ids.some((id) => active.includes(id))) setClip(undefined)
  }
  function copy(cut = false) {
    if (!selected.length) return
    setClip(cut ? { mode: 'cut', ids: active } : { mode: 'copy', items: selected })
    notify(cut ? 'Hedef alanı seçin ve sonrasına yapıştırın.' : selected.length + ' alan kopyalandı.')
  }
  function paste() {
    if (!clip) return
    if (clip.mode === 'cut') {
      if (clip.ids.some((id) => active.includes(id))) {
        notify('Kesilen alanların dışında bir hedef seçin.')
        return
      }
      change(moveFields(fields, clip.ids, last + 1), clip.ids)
      setClip(undefined)
    } else {
      const items = duplicateFields(fields, clip.items, nextId)
      const next = [...fields]
      next.splice(last + 1, 0, ...items)
      change(
        next,
        items.map((f) => f.draftId),
      )
    }
  }
  function drop(e: DragEvent, to: number) {
    e.preventDefault()
    e.stopPropagation()
    indicate(undefined)
    const type = e.dataTransfer.getData('application/istra-type') as StudioTool
    if (Object.hasOwn(tools, type)) return add(type, to)
    const id = e.dataTransfer.getData('application/istra-field')
    if (!fields.some((f) => f.draftId === id)) return
    const group = active.includes(id) ? active : [id]
    change(moveFields(fields, group, to), group)
  }
  function nudge(up: boolean) {
    change(moveFields(fields, active, up ? first - 1 : last + 2))
  }
  function shortcuts(event: KeyboardEvent) {
    if (event.key === 'Escape' && clip?.mode === 'cut') {
      event.preventDefault()
      event.stopPropagation()
      setClip(undefined)
      notify('')
      return
    }
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('input,select,textarea,[contenteditable]')
    )
      return
    if (!event.ctrlKey && !event.metaKey) return
    const commands: Record<string, () => void> = {
      z: () => restore(event.shiftKey),
      y: () => restore(true),
      a: () => select(fields.map((f) => f.draftId)),
      c: () => copy(),
      x: () => copy(true),
      v: paste,
    }
    const key = event.key.toLowerCase()
    if (Object.hasOwn(commands, key)) {
      event.preventDefault()
      event.stopPropagation()
      commands[key]()
    }
  }
  return {
    field,
    selected,
    first,
    last,
    choose,
    patch,
    arrange,
    canArrange,
    changeType,
    add,
    remove,
    copy,
    paste,
    clip,
    canUndo: !!past.length,
    canRedo: !!future.length,
    restore,
    drop,
    nudge,
    shortcuts,
    notice,
    slot,
    indicate,
  }
}
