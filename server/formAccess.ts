import { privateCapture } from '../src/domain/capture.ts'
import { canEdit, projectValues, visibleFields } from '../src/domain/formAccess.ts'
import { formFieldsOf } from '../src/domain/engine.ts'
import { fieldVisible } from '../src/domain/fields.ts'
import { gridText, rowsOf } from '../src/domain/grid.ts'
import type { FormField, FormValues, Persona, Request, WorkflowSnapshot } from '../src/domain/types.ts'
import { Problem } from './database.ts'

export function requestFor(request: Request, fields: FormField[], visible: FormField[]): Request {
  const formData = projectValues(visible, request.formData)
  const title = fields.find((f) => f.type === 'text' && !privateCapture(f) && request.formData[f.key])
  const labels = request.lookupLabels
  return {
    ...request,
    formData,
    title: title && !Object.hasOwn(formData, title.key) ? undefined : request.title,
    lookupLabels:
      labels && Object.fromEntries(Object.entries(labels).filter(([key]) => Object.hasOwn(formData, key))),
  }
}

function denied(): never {
  throw new Problem(403, 'Bu alanı veya sütunu değiştirme yetkiniz yok.')
}

// Rehydrate protected values from the stored record, never from the client.
// An omitted private value on a correction is not a request to delete it.
export function prepareValues(
  graph: WorkflowSnapshot,
  actor: Persona,
  input: FormValues,
  previous: FormValues = {},
  review = false,
) {
  const fields = formFieldsOf(graph)
  const visible = new Map(visibleFields(fields, actor).map((f) => [f.key, f]))
  for (const f of fields) {
    const shown = visible.get(f.key)
    const supplied = Object.hasOwn(input, f.key)
    const writable = shown && canEdit(f, actor)
    if (!writable) {
      if (supplied && (!shown || (!f.fill && !f.computed) || review)) denied()
      if (!review && !f.computed && !f.fill && Object.hasOwn(previous, f.key)) {
        input[f.key] = previous[f.key]
      }
      continue
    }
    if (!f.grid || (review && !supplied)) continue
    const columns = f.grid
    const readable = new Set(shown.grid?.map((c) => c.key))
    const restricted = columns.filter((c) => !readable.has(c.key) || !canEdit(c, actor))
    const before = rowsOf(String(previous[f.key] ?? ''))
    const rows = rowsOf(String(input[f.key] ?? ''))
    if (
      !review &&
      before.length &&
      ((f.tools?.delete === false && rows.length < before.length) ||
        (f.tools?.add === false && rows.length > before.length))
    )
      denied()
    if (
      restricted.some((c) => !c.bind && c.type !== 'formula' && before.some((r) => r[c.key])) &&
      before.length !== rows.length
    )
      denied()
    for (const [i, row] of rows.entries()) {
      for (const c of restricted) {
        const derived = c.type === 'formula' || c.bind
        const present = Object.hasOwn(row, c.key)
        if (present && !readable.has(c.key)) denied()
        if (!derived && present && row[c.key] !== (before[i]?.[c.key] ?? '')) denied()
        if ((!derived || (review && c.bind)) && before[i]?.[c.key] !== undefined) {
          row[c.key] = before[i][c.key]
        }
      }
    }
    if (rows.length) input[f.key] = gridText(rows)
  }
  for (const f of fields) {
    if (
      Object.hasOwn(previous, f.key) &&
      (!visible.has(f.key) || !canEdit(f, actor)) &&
      !fieldVisible(f, { ...previous, ...input })
    )
      denied()
  }
}
