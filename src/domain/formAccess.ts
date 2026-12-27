import { hasRole } from './access.ts'
import { gridText, rowsOf, type GridColumn } from './grid.ts'
import type { FieldAccess, FormField, FormValues, Persona } from './types.ts'

function allowed(roles: string[] | undefined, actor: Persona) {
  return !roles || roles.some((role) => hasRole(actor, role))
}

export function canEdit(field: FieldAccess, actor: Persona) {
  return allowed(field.viewRoles, actor) && allowed(field.editRoles, actor)
}

function identifiers(expression?: string) {
  return expression?.match(/[\p{L}_][\p{L}\d_]*/gu) ?? []
}

// Formula columns may only use earlier columns. Never send a derived value
// when any input in its dependency chain is private.
function visibleColumns(columns: GridColumn[], actor: Persona) {
  const visible = new Set<string>()
  const lookup = columns.find((c) => c.type === 'lookup')
  const showLookup =
    !lookup ||
    (allowed(lookup.viewRoles, actor) &&
      (!lookup.rowFilter || allowed(columns.find((c) => c.key === lookup.rowFilter?.key)?.viewRoles, actor)))
  const result = columns.filter((c) => {
    if (
      !allowed(c.viewRoles, actor) ||
      ((c.bind || c.type === 'lookup') && !showLookup) ||
      (c.type === 'formula' && identifiers(c.formula).some((k) => !visible.has(k)))
    )
      return false
    visible.add(c.key)
    return true
  })
  return result.map((c) => {
    const omitCheck =
      c.check &&
      ((c.check.other && !visible.has(c.check.other)) || (c.check.reason && !visible.has(c.check.reason)))
    return { ...c, check: omitCheck ? undefined : c.check, readOnly: !canEdit(c, actor) }
  })
}

export function visibleFields(fields: FormField[], actor: Persona): FormField[] {
  const hidden = new Set(fields.filter((f) => !allowed(f.viewRoles, actor)).map((f) => f.key))
  const projected = fields.map((f) => {
    if (!f.grid) return f
    const grid = visibleColumns(f.grid, actor)
    if (!grid.length) hidden.add(f.key)
    return { ...f, grid }
  })
  let changed = true
  while (changed) {
    changed = false
    for (const f of projected) {
      if (hidden.has(f.key)) continue
      const rule = f.computed
      const sources = rule?.op === 'formula' ? identifiers(rule.expression) : (rule?.operands ?? [])
      const missingColumn =
        rule?.op === 'sumLines' &&
        rule.column &&
        !projected.find((g) => g.key === rule.operands[0])?.grid?.some((c) => c.key === rule.column)
      if (
        missingColumn ||
        [...sources, f.fill?.from, f.visibleIf?.key, ...(f.parents ?? [])].some((k) => k && hidden.has(k))
      ) {
        hidden.add(f.key)
        changed = true
      }
    }
  }
  return projected
    .filter((f) => !hidden.has(f.key))
    .map((f) => ({
      ...f,
      events: f.events?.filter(
        (e) => !(e.source && hidden.has(e.source)) && !(e.condition && hidden.has(e.condition.key)),
      ),
    }))
}

export function projectValues(fields: FormField[], data: FormValues) {
  const result: FormValues = {}
  for (const f of fields) {
    if (!Object.hasOwn(data, f.key)) continue
    if (f.grid && data[f.key]) {
      const allowed = new Set(f.grid.map((c) => c.key))
      try {
        result[f.key] = gridText(
          rowsOf(String(data[f.key])).map((row) =>
            Object.fromEntries(Object.entries(row).filter(([k]) => allowed.has(k))),
          ),
        )
      } catch {
        /* A malformed draft cannot be safely shown. */
      }
    } else result[f.key] = data[f.key]
  }
  return result
}
