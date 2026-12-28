import { Fragment, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import type { FormField } from '../../domain/types'
import { fieldGroups, fieldSpan } from '../../domain/layout'

function Section({
  title,
  invalid,
  children,
}: {
  title: string
  invalid?: Record<string, string> | number
  children: ReactNode
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (invalid && ref.current) ref.current.open = true
  }, [invalid])
  return (
    <details open ref={ref} className="group/section min-w-0">
      <summary className="mb-3 flex min-h-8 cursor-pointer list-none items-center gap-1.5 break-words border-b border-(--border) pb-1 font-medium text-(--fg-1)">
        <ChevronRight size={16} className="shrink-0 group-open/section:rotate-90" aria-hidden="true" />
        {title}
        {invalid && <span className="ml-auto text-xs text-(--rejected)">Kontrol edin</span>}
      </summary>
      {children}
    </details>
  )
}

// Use the available space in a panel, not the browser width. A phone preview
// inside a wide editor must behave like the same form opened on a phone.
export function FormLayout<T extends FormField>({
  fields,
  children,
  errors,
  validationAttempt,
  detail,
  editor,
  identity,
  spanOf,
}: {
  fields: T[]
  children: (field: T, index: number) => ReactNode
  errors?: Record<string, string>
  validationAttempt?: number
  detail?: boolean
  editor?: boolean
  identity?: (field: T) => string
  spanOf?: (field: T) => number
}) {
  const groups = fieldGroups(fields)
  const showTabs = (editor || detail) && groups.some((g) => g.tab !== 'Genel')
  const legacy =
    detail && !fields.some((f) => f.span !== undefined || f.tabletSpan || f.phoneSpan || f.half || f.newRow)
  return (
    <div className="form-layout min-w-0 space-y-4">
      {groups.map(({ tab, section, start, items }, i) => {
        const id = identity?.(items[0]) ?? items[0].key
        const grid = (
          <div className={'form-tracks ' + (detail ? 'gap-1' : 'gap-3')}>
            {items.map((field, j) => {
              const span = spanOf?.(field) ?? fieldSpan(field, legacy)
              return (
                <div
                  key={identity?.(field) ?? field.key}
                  className={
                    'form-cell min-w-0 break-words ' +
                    (detail ? 'rounded-md bg-(--surface) p-3' : '') +
                    (field.framed && !editor
                      ? ' rounded-lg border border-(--border) bg-(--bg-sidebar) p-3'
                      : '')
                  }
                  data-field={field.key}
                  data-span={span}
                  data-new-row={field.newRow || undefined}
                  style={
                    {
                      '--field-tracks': span,
                      '--tablet-tracks': editor ? span : (field.tabletSpan ?? span),
                      '--phone-tracks': editor ? 12 : (field.phoneSpan ?? 12),
                    } as CSSProperties
                  }
                >
                  {children(field, start + j)}
                </div>
              )
            })}
          </div>
        )
        return (
          <Fragment key={id}>
            {showTabs && tab !== groups[i - 1]?.tab && (
              <h3 className="break-words text-sm font-semibold">{tab}</h3>
            )}
            {section && !editor ? (
              <Section
                title={section}
                invalid={items.some((f) => !!errors?.[f.key]) ? (validationAttempt ?? errors) : undefined}
              >
                {grid}
              </Section>
            ) : (
              <>
                {section && <p className="break-words text-xs font-medium text-(--fg-2)">{section}</p>}
                {grid}
              </>
            )}
          </Fragment>
        )
      })}
    </div>
  )
}
