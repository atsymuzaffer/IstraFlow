import { Fragment, useState, useRef } from 'react'
import { Plus, Trash2, ArrowDown, ArrowUp, Copy } from 'lucide-react'
import type { LookupOption } from '../../domain/lookup'
import {
  rowChecks,
  gridText,
  rowOptions,
  editCell,
  rowsOf,
  rowLimit,
  recalculate,
  numeric,
  locked,
  sumColumn,
  cellLimit,
  type GridColumn,
  type Row,
} from '../../domain/grid'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import { LineEditor } from './LineEditor'
import { readLines } from '../../domain/fields'
import { formatFormFieldValue } from '../../lib/formFields'

type Props = {
  tools?: import('../../domain/types').FormField['tools']
  label: string
  columns: GridColumn[]
  text: string
  options?: LookupOption[]
  onChange?: (text: string) => void
  review?: boolean
  importOptions?: (text: string) => Promise<LookupOption[]>
}
function detailCount(text:string){
  try{return rowsOf(text).length}catch{return '?'}
}
const totals = (cols: GridColumn[], rows: Row[]) =>
  cols
    .filter((c) => c.sum && numeric(c))
    .map((c) => (
      <span key={c.key} className="tabular-nums">
        {c.label} toplamı{' '}
        {sumColumn(rows, c.key)?.toLocaleString('tr', { minimumFractionDigits: 2 }) ?? '—'}
      </span>
    ))
export function DataGrid({ tools, label, columns, text, options, onChange, review, importOptions }: Props) {
  const [search, filter] = useState('')
  const [group, groupBy] = useState('')
  const [sort, order] = useState({ key: '', reverse: false })
  const [error, fail] = useState('')
  const [expanded, expand] = useState('')
  const [busy, wait] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const editing = !!onChange && !review
  const copy = editing && tools?.add!==false && tools?.copy!==false
  const remove = editing && tools?.delete!==false
  const allowImport = editing && tools?.import!==false && tools?.add!==false && tools?.delete!==false && !columns.some(c=>c.readOnly && !locked(c))
  let rows: Row[]
  try {
    rows = rowsOf(text)
  } catch {
    return (
      <div role="alert">
        Tablo verisi okunamadı. {editing && <Button onClick={() => onChange?.('')}>Temizle</Button>}
      </div>
    )
  }
  const key = columns.find((c) => c.type === 'lookup')
  function save(next: Row[]) {
    try {
      onChange?.(gridText(next))
      fail('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function change(index: number, c: GridColumn, value: string) {
    if (!onChange || c.readOnly || locked(c) || (review && !c.review)) return
    const updated = editCell(columns, rows[index], c, value, review ? undefined : options)
    save(rows.map((row, i) => (i === index ? updated : row)))
  }
  function cell(c: GridColumn, r: Row, i: number) {
    const value = r[c.key] ?? ''
    const disabled = !onChange || c.readOnly || locked(c) || (review && (!c.review || c.type === 'lookup'))
    const name = c.label + ' ' + (i + 1)
    if (c.type === 'detail') {
      const id = i + '-' + c.key
      return (
        <Button
          size="sm"
          aria-label={name}
          aria-expanded={id === expanded}
          onClick={() => expand(expanded === id ? '' : id)}
        >
          Detay ({c.children ? detailCount(value) : readLines(value).length})
        </Button>
      )
    }
    if (disabled)
      return (
        <span className="block max-w-72 break-words">
          {c.type === 'checkbox' ? (value ? 'Evet' : 'Hayır') : value || '—'}
        </span>
      )
    const size = c.width==='wide'?' min-w-52':c.width==='compact'?' min-w-20':' min-w-28'
    const props = { 'aria-label': name, value, className: inputClass() + size }
    if (c.type === 'checkbox')
      return (
        <input
          aria-label={name}
          type="checkbox"
          checked={value === 'yes'}
          onChange={(e) => change(i, c, e.target.checked ? 'yes' : '')}
        />
      )
    if (c.type === 'select' || c.type === 'lookup') {
      const items =
        c.type === 'lookup'
          ? rowOptions(c, r, options)
          : (c.choices ?? []).map((v) => ({ value: v, label: v }))
      return (
        <select
          {...props}
          disabled={!!c.rowFilter && (!r[c.rowFilter.key] || !options)}
          onChange={(e) => change(i, c, e.target.value)}
        >
          <option value="">
            {c.rowFilter && !r[c.rowFilter.key]
              ? 'Önce ' + columns.find((p) => p.key === c.rowFilter?.key)?.label + ' seçin'
              : 'Seçin'}
          </option>
          {items?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )
    }
    return (
      <input
        {...props}
        type={c.type === 'date' ? 'date' : 'text'}
        maxLength={cellLimit}
        inputMode={c.type === 'number' ? 'decimal' : 'text'}
        onChange={(e) => change(i, c, e.target.value)}
      />
    )
  }
  async function transfer(file?: File) {
    wait(true)
    fail('')
    try {
      const lib = await import('../../lib/gridWorkbook')
      if (!file) lib.downloadGrid(columns, rows)
      else if (editing) {
        const next = await lib.importGrid(file, columns, options, importOptions)
        if (!rows.length || window.confirm('Mevcut satırlar Excel verileriyle değiştirilsin mi?')) {
          onChange?.(next)
          filter('')
          expand('')
        }
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Excel işlemi tamamlanamadı.')
    } finally {
      wait(false)
    }
  }
  const sorted = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) =>
      Object.values(r).join(' ').toLocaleLowerCase('tr').includes(search.trim().toLocaleLowerCase('tr')),
    )
  const by = columns.find((c) => c.key === sort.key)
  if (by)
    sorted.sort((a, b) => {
      const x = a.r[by.key] ?? '',
        y = b.r[by.key] ?? ''
      return (
        (sort.reverse ? -1 : 1) *
        (numeric(by) ? Number(x.replace(',', '.')) - Number(y.replace(',', '.')) : x.localeCompare(y, 'tr'))
      )
    })
  const groups = new Map<string, typeof sorted>()
  for (const pair of sorted) {
    const name = group ? pair.r[group] || 'Boş' : ''
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(pair)
  }
  return (
    <fieldset
      disabled={busy}
      aria-label={label}
      className="min-w-0 space-y-3 rounded-lg border border-(--border) bg-(--bg-sidebar) p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={inputClass() + ' max-w-44'}
          aria-label="Satırlarda ara"
          placeholder="Satırlarda ara"
          type="search"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <select
          className={inputClass() + ' max-w-44'}
          aria-label="Grupla"
          value={group}
          onChange={(e) => groupBy(e.target.value)}
        >
          <option value="">Gruplama yok</option>
          {columns
            .filter((c) => c.type !== 'detail')
            .map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
        </select>
        {tools?.export!==false && <Button size="sm" onClick={() => transfer()}>
          Excel indir
        </Button>}
        {editing && (
          <>
            {allowImport && <>
            <input
              type="file"
              ref={input}
              className="hidden"
              aria-label="Excel dosyası"
              accept=".xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void transfer(file)
                e.target.value = ''
              }}
            />
            <Button size="sm" onClick={() => input.current?.click()}>
              Excel yükle
            </Button>
            </>}
            {key && !key.rowFilter && !key.readOnly && (
              <Button
                size="sm"
                disabled={!options?.length || options.length > rowLimit}
                onClick={() => {
                  if (
                    options &&
                    (!rows.length || window.confirm('Mevcut satırlar SQL listesiyle değiştirilsin mi?'))
                  ) {
                    save(options.map((o) => recalculate(columns, { [key.key]: o.value }, options)))
                    filter('')
                    expand('')
                  }
                }}
              >
                SQL listesini getir
              </Button>
            )}
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-(--rejected)">
          {error}
        </p>
      )}
      <div className="max-h-96 overflow-auto rounded-md border border-(--border)">
        <table aria-label={label} className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-(--surface)">
            <tr>
              <th className="p-2">#</th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={(c.width==='wide'?'min-w-52 ':c.width==='compact'?'min-w-20 ':'')+('p-2 ' + (numeric(c) ? 'text-right' : ''))}
                  aria-sort={sort.key === c.key ? (sort.reverse ? 'descending' : 'ascending') : 'none'}
                >
                  <button
                    type="button"
                    className="whitespace-nowrap py-1"
                    onClick={() => order({ key: c.key, reverse: sort.key === c.key && !sort.reverse })}
                  >
                    {c.label}
                    {c.required ? ' *' : ''}
                    {sort.key === c.key &&
                      (sort.reverse ? (
                        <ArrowDown className="inline" size={14} />
                      ) : (
                        <ArrowUp className="inline" size={14} />
                      ))}
                  </button>
                </th>
              ))}
              {(copy || remove) && <th className="p-2">İşlem</th>}
            </tr>
          </thead>
          <tbody>
            {!sorted.length && (
              <tr>
                <td className="p-4 text-center text-(--fg-2)" colSpan={columns.length + 2}>
                  {rows.length ? 'Eşleşme yok.' : 'Henüz satır yok.'}
                </td>
              </tr>
            )}
            {[...groups].map(([name, items]) => (
              <Fragment key={name}>
                {group && (
                  <tr>
                    <th colSpan={columns.length + 2} className="bg-(--surface) p-2">
                      <div className="flex flex-wrap gap-3">
                        {name} ({items.length})
                        {totals(
                          columns,
                          items.map((item) => item.r),
                        )}
                      </div>
                    </th>
                  </tr>
                )}
                {items.map(({ r, i }) => {
                  const checks=rowChecks(columns,r)
                  const blocking=checks.some(c=>c.blocking)
                  return (
                  <Fragment key={i}>
                    <tr className={'border-t border-(--border) '+(blocking?'bg-(--rejected)/10':checks.length?'bg-(--pending)/10':'')}>
                      <td className="p-2 text-(--fg-2)">{i + 1}</td>
                      {columns.map((c) => (
                        <td key={c.key} className={'p-2 ' + (numeric(c) ? 'text-right tabular-nums' : '')}>
                          {cell(c, r, i)}
                        </td>
                      ))}
                      {(copy || remove) && (
                        <td className="p-2">
                          <div className="flex">
                            {copy && <Button
                              variant="ghost"
                              size="sm"
                              aria-label={i + 1 + '. satırı kopyala'}
                              disabled={rows.length >= rowLimit}
                              onClick={() => save([...rows, { ...r }])}
                            >
                              <Copy size={14} />
                            </Button>}
                            {remove && <Button
                              variant="ghost"
                              size="sm"
                              aria-label={i + 1 + '. satırı sil'}
                              onClick={() => {
                                expand('')
                                save(rows.filter((_, j) => i !== j))
                              }}
                            >
                              <Trash2 size={14} />
                            </Button>}
                          </div>
                        </td>
                      )}
                    </tr>
                    {checks.length>0 && <tr><td colSpan={columns.length+2} className="p-2">
                      <div role="status" className={blocking?'text-(--rejected)':'text-(--pending)'}>
                        {i+1}. satır / {checks.map(check=>check.message).join(' ')}
                      </div>
                    </td></tr>}
                    {columns
                      .filter((c) => c.type === 'detail' && expanded === i + '-' + c.key)
                      .map((c) => (
                        <tr key={c.key}>
                          <td colSpan={columns.length + 2} className="p-3">
                            {c.children ? (
                              <DataGrid label={c.label + ' / ' + (i+1) + '. satır'} columns={c.children}
                                text={r[c.key] ?? ''} tools={{export:tools?.export,import:tools?.import}}
                                onChange={onChange && !c.readOnly && (editing || (review && c.review)) ? v=>change(i,c,v) : undefined}/>
                            ) : onChange && !c.readOnly && (editing || (review && c.review)) ? (
                              <LineEditor value={r[c.key] ?? ''} onChange={(v) => change(i, c, v)} />
                            ) : (
                              formatFormFieldValue(
                                { type: 'lines', key: c.key, label: c.label, required: false },
                                r[c.key],
                              )
                            )}
                          </td>
                        </tr>
                      ))}
                  </Fragment>
                )})}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {editing && tools?.add!==false && (
          <Button
            size="sm"
            disabled={rows.length >= rowLimit}
            onClick={() => {
              save([...rows, recalculate(columns, {}, options)])
              filter('')
            }}
          >
            <Plus size={14} />
            Satır ekle
          </Button>
        )}
        <span className="text-(--fg-2)">
          {sorted.length} / {rows.length} satır
        </span>
        <div className="flex flex-wrap gap-3 font-medium">{totals(columns, rows)}</div>
      </div>
    </fieldset>
  )
}
