import { useEffect, useState } from 'react'
import { api } from '../../domain/client'
import type { CardSpec, ResultTable } from '../../domain/board'
import { inputClass } from '../ui/controls'
import { Button } from '../ui/Button'

const numbers = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 })
function display(value: string | number) {
  return typeof value === 'number' ? numbers.format(value) : value || '—'
}

function Result({ table, kind }: { table: ResultTable; kind: CardSpec['kind'] }) {
  const { headings, rows } = table
  if (!rows.length) return <p className="py-5 text-(--fg-2)">Bu seçimle eşleşen kayıt yok.</p>
  if (kind === 'number')
    return (
      <div className="py-5">
        <p className="text-4xl font-semibold tabular-nums">{display(rows[0][1])}</p>
        <p className="mt-2 text-(--fg-2)">{headings[1]}</p>
      </div>
    )
  if (kind === 'bars') {
    const peak = Math.max(1, ...rows.map((row) => Math.abs(Number(row[1]))))
    return (
      <figure>
        <figcaption className="mb-3 text-(--fg-2)">{headings.join(' · ')}</figcaption>
        {rows.map(([label, n]) => (
          <div key={label} className="mb-3">
            <div className="mb-1 flex justify-between gap-2">
              <span className="truncate" title={String(label)}>
                {label}
              </span>
              <b className="tabular-nums">{display(n)}</b>
            </div>
            <div className="h-2 overflow-hidden rounded bg-(--surface)">
              <div
                className={'h-full rounded ' + (Number(n) < 0 ? 'bg-(--rejected)' : 'bg-(--accent)')}
                style={{ width: (Math.abs(Number(n)) * 100) / peak + '%' }}
              />
            </div>
          </div>
        ))}
      </figure>
    )
  }
  return (
    <table className="w-full text-left whitespace-nowrap tabular-nums">
      <thead className="sticky top-0 bg-(--surface)">
        <tr>
          {headings.map((h, i) => (
            <th className="px-3 py-2 font-medium" key={i}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr
            key={i}
            className={
              'border-b border-(--border) ' +
              (kind === 'pivot' && i === rows.length - 1 ? 'font-semibold bg-(--surface)' : '')
            }
          >
            {row.map((v, j) => (
              <td key={j} className="px-3 py-2">
                {display(v)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function ReportCard({ spec, canExport }: { spec: CardSpec; canExport: boolean }) {
  const [draft, change] = useState(spec)
  const [applied, apply] = useState<CardSpec | undefined>(() =>
    spec.parameters?.some((p) => p.required && !p.value.trim()) ? undefined : spec,
  )
  if (!draft.parameters?.length) return <Executed spec={spec} canExport={canExport} />
  return (
    <>
      <div className="flex flex-wrap gap-2 items-end mb-3">
        {draft.parameters.map((p, i) => (
          <label key={i} className="min-w-0 flex-1 basis-32">
            {p.label}
            {p.required ? ' *' : ''}
            <input
              className={inputClass()}
              required={p.required}
              maxLength={128}
              value={p.value}
              onChange={(e) =>
                change({
                  ...draft,
                  parameters: draft.parameters?.map((q, j) =>
                    i === j ? { ...q, value: e.target.value } : q,
                  ),
                })
              }
            />
          </label>
        ))}
        <Button
          disabled={draft.parameters.some((p) => p.required && !p.value.trim())}
          onClick={() => apply({ ...draft })}
        >
          Çalıştır
        </Button>
      </div>
      {applied && draft.parameters === applied.parameters ? (
        <Executed key={JSON.stringify(applied)} spec={applied} canExport={canExport} />
      ) : (
        <p>Parametreleri girip raporu çalıştırın.</p>
      )}
    </>
  )
}
function Executed({ spec, canExport }: { spec: CardSpec; canExport: boolean }) {
  const [table, set] = useState<ResultTable>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    let alive = true
    api('board/run', { spec, format: 'json' })
      .then((value) => {
        if (alive) set(value)
      })
      .catch((e) => {
        if (alive) fail(e.message)
      })
    return () => {
      alive = false
    }
  }, [spec])
  async function download(format: 'pdf' | 'xlsx') {
    wait(true)
    fail('')
    try {
      const res = await fetch('/api/board/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Istra': '1' },
        body: JSON.stringify({ spec, format }),
      })
      if (!res.ok) throw new Error((await res.json()).error || 'Dosya indirilemedi.')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = spec.title + '.' + format
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {error && (
        <p role="alert" className="text-(--rejected)">
          {error}
        </p>
      )}
      {!table ? (
        !error && <p>Rapor yükleniyor…</p>
      ) : (
        <>
          <div className="max-h-80 flex-1 overflow-auto">
            <Result table={table} kind={spec.kind} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-(--border) pt-2">
            <span className="mr-auto text-(--fg-2)">
              {table.sample} kayıt{table.limit ? ' · SQL sınırı ' + table.limit : ''}
            </span>
            {canExport && (
              <>
                <Button size="sm" disabled={busy} onClick={() => download('xlsx')}>
                  Excel
                </Button>
                <Button size="sm" disabled={busy} onClick={() => download('pdf')}>
                  PDF
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </>
  )
}
