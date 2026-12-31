import { t } from '../../lib/i18n'
import { displayFields } from '../../lib/displayFields'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import { fieldVisible } from '../../domain/fields'
import { rowsOf, sumColumn, type GridColumn } from '../../domain/grid'
import { defaultLayout, type PrintLayout } from '../../domain/print'
import type { Request, WorkflowSnapshot, FormField } from '../../domain/types'
import { formatFormFieldValue } from '../../lib/formFields'
import { formatDateTime } from '../../lib/format'
import { requestStatusLabel } from '../../lib/trLabels'
import { Button } from '../ui/Button'
import { Signed } from './Signature'
import './print.css'

function Table({ columns, value }: { columns: GridColumn[]; value: string }) {
  const rows = rowsOf(value)
  if (!rows.length || !columns.length) return <>—</>
  return (
    <table>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c.key}>{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {columns.map((c) => {
              const v = r[c.key] ?? ''
              return (
                <td key={c.key}>
                  {c.type === 'detail' && v ? (
                    c.children ? (
                      <Table columns={c.children} value={v} />
                    ) : (
                      formatFormFieldValue({ ...c, type: 'lines', required: false }, v)
                    )
                  ) : c.type === 'checkbox' ? (
                    v ? (
                      '✓'
                    ) : (
                      '—'
                    )
                  ) : (
                    v || '—'
                  )}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
      {columns.some((c) => c.sum) && (
        <tfoot>
          <tr>
            {columns.map((c) => (
              <th key={c.key}>{c.sum ? sumColumn(rows, c.key) : null}</th>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  )
}
export function Sheet({
  layout,
  fields,
  request,
  submitter,
}: {
  layout: PrintLayout
  fields: FormField[]
  request?: Request
  submitter?: string | null
}) {
  return (
    <section className="document-sheet">
      <h1>{layout.title}</h1>
      {layout.blocks.map((b, i) => {
        const field = b.kind === 'field' ? fields.find((f) => f.key === b.value) : undefined
        if (b.kind === 'field' && !field) return null
        const value = field && request ? String(request.formData[field.key] ?? '') : ''
        return (
          <div key={i} className={b.half ? 'half' : ''}>
            {b.kind === 'heading' && <h2>{b.value}</h2>}
            {b.kind === 'line' && <hr />}
            {b.kind === 'text' && <p>{b.value}</p>}
            {b.kind === 'meta' && (
              <p>
                {request
                  ? [
                      '#' + request.id.slice(-6),
                      submitter,
                      formatDateTime(request.createdAt),
                      requestStatusLabel(request.status),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Talep no · Başvuran · Tarih · Durum'}
              </p>
            )}
            {field && (
              <>
                <b>{field.label}</b>
                {!request ? (
                  <p>—</p>
                ) : field.type === 'grid' ? (
                  <Table columns={field.grid ?? []} value={value} />
                ) : field.widget === 'signature' && value ? (
                  <Signed value={value} />
                ) : (
                  <p>{formatFormFieldValue(field, value, request.lookupLabels?.[field.key])}</p>
                )}
              </>
            )}
          </div>
        )
      })}
    </section>
  )
}

export function PaperDialog({
  children,
  title,
  close,
}: {
  children: ReactNode
  title: string
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      aria-label={title}
      ref={dialog}
      onCancel={close}
      className="m-auto max-h-[92dvh] w-[min(96vw,1060px)] rounded-lg border border-(--border) bg-(--bg) text-xs text-(--fg-1) backdrop:bg-black/60"
    >
      {children}
    </dialog>,
    document.body,
  )
}
export function PrintRequest({
  request,
  snapshot,
  name,
  submitter,
}: {
  request: Request
  snapshot: WorkflowSnapshot
  name?: string
  submitter?: string | null
}) {
  const [open, set] = useState(false)
  const fields = displayFields(snapshot).filter((f) => fieldVisible(f, request.formData))
  const sheet = (
    <Sheet
      layout={snapshot.printLayout ?? defaultLayout(name ?? 'Talep', fields)}
      fields={fields}
      request={request}
      submitter={submitter}
    />
  )
  return (
    <>
      <Button size="sm" onClick={() => set(true)}>
        <Printer size={14} />
        {t('Belge önizle')}
      </Button>
      {open && (
        <>
          <PaperDialog title={t('Belge önizleme')} close={() => set(false)}>
            <div className="sticky top-0 flex items-center gap-2 bg-(--bg-sidebar) p-3">
              <h2 className="mr-auto font-semibold">{t('Kaydedilen talep')} · A4</h2>
              <Button onClick={() => set(false)}>{t('Kapat')}</Button>
              <Button variant="primary" onClick={() => window.print()}>
                {t('Yazdır / PDF')}
              </Button>
            </div>
            <div className="p-4">{sheet}</div>
          </PaperDialog>
          {createPortal(
            <div aria-hidden="true" className="print-copy">
              {sheet}
            </div>,
            document.body,
          )}
        </>
      )}
    </>
  )
}
