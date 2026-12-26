import { useEffect, useState, type DragEvent } from 'react'
import { ArrowDown, ArrowUp, Copy, Eye, GripVertical, Pencil, Trash2, Undo2 } from 'lucide-react'
import type { FormField, FormFieldType } from '../../domain/types'
import { computedFormFieldValue, isRequired, validateFormValues } from '../../domain/engine'
import { GridStudio } from './GridStudio'
import { numeric, orderColumns } from '../../domain/grid'
import { FormTabs } from '../requests/FormTabs'
import type { SavedLookup } from '../../domain/lookup'
import { formulaSources, formulaIssue, formPages, renameDependencies } from '../../domain/fields'
import { api } from '../../domain/client'
import { FieldControl } from '../requests/NewRequestPanel'
import { Button } from '../ui/Button'
import { inputClass, textareaClass } from '../ui/controls'

type Field = FormField & { draftId: string }
const label = 'grid gap-1 text-xs text-(--fg-2)'
const tools: Record<FormFieldType, string> = {
  text: 'Metin',
  textarea: 'Uzun metin',
  number: 'Sayı',
  date: 'Tarih',
  time: 'Saat',
  email: 'E-posta',
  tel: 'Telefon',
  checkbox: 'Onay kutusu',
  select: 'Seçim listesi',
  multi: 'Çoklu seçim',
  lookup: 'SQL listesi',
  lines: 'Detay tablosu',
  grid: 'Veri tablosu',
}

export function FormStudio({ fields, update }: { fields: Field[]; update: (fields: Field[]) => void }) {
  const [selection, select] = useState(fields[0]?.draftId)
  const [preview, toggle] = useState(false)
  const [narrow, resize] = useState(false)
  const [values, fill] = useState<Record<string, string>>({})
  const [errors, validate] = useState<Record<string, string>>()
  const [undo, remember] = useState<Field[][]>([])
  const [sources, list] = useState<SavedLookup[]>([])
  const [tab, selectTab] = useState('')
  const pages = formPages(fields, values, tab)
  const [message, notify] = useState('')
  const field = fields.find((f) => f.draftId === selection) ?? fields[0]
  const index = fields.indexOf(field)
  useEffect(() => {
    api('studio/sources')
      .then((data) => list(data.lookups))
      .catch((e) => notify(e.message))
  }, [])
  function change(next: Field[]) {
    remember([...undo.slice(-39), fields])
    update(next)
    validate(undefined)
  }
  function patch(p: Partial<Field>) {
    change(
      fields.map((f) => {
        if (f === field) return { ...f, ...p }
        if (p.key === undefined) return f
        return renameDependencies(f, field.key, p.key)
      }),
    )
  }
  function add(type: FormFieldType, at = fields.length, copy?: Field) {
    let num = fields.length + 1
    while (fields.some((f) => f.key === 'alan' + num)) num++
    const item: Field = {
      type,
      required: false,
      grid: type === 'grid' ? orderColumns() : undefined,
      ...copy,
      label: copy ? copy.label + ' kopyası' : tools[type],
      key: 'alan' + num,
      draftId: crypto.randomUUID(),
    }
    const next = [...fields]
    next.splice(at, 0, item)
    change(next)
    select(item.draftId)
  }
  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0) return
    const next = [...fields]
    next.splice(to, 0, ...next.splice(from, 1))
    change(next)
    select(fields[from].draftId)
  }
  function drop(e: DragEvent, to: number) {
    e.preventDefault()
    e.stopPropagation()
    const type = e.dataTransfer.getData('application/istra-type') as FormFieldType
    if (Object.hasOwn(tools, type)) return add(type, to)
    const id = e.dataTransfer.getData('application/istra-field')
    move(
      fields.findIndex((f) => f.draftId === id),
      to,
    )
  }
  const controllers = fields.filter(
    (f) => f !== field && !f.visibleIf && (f.type === 'checkbox' || f.type === 'select'),
  )
  const parent = controllers.find((f) => f.key === field?.visibleIf?.key)
  const lookups = fields.filter((f) => f.type === 'lookup' && f.lookupId)
  const selectedSource = sources.find(
    (s) => s.id === lookups.find((f) => f.key === field?.fill?.from)?.lookupId,
  )
  const tables = fields
    .filter((f) => !f.visibleIf)
    .flatMap((f) =>
      f.type === 'lines'
        ? [{ value: JSON.stringify([f.key]), label: f.label }]
        : f.type === 'grid'
          ? (f.grid ?? [])
              .filter(numeric)
              .map((c) => ({ value: JSON.stringify([f.key, c.key]), label: f.label + ' / ' + c.label }))
          : [],
    )
  const sourcesForFormula = field ? formulaSources(fields, field.key) : []
  const expression = field?.computed?.op === 'formula' ? field.computed.expression : ''
  function setExpression(text: string) {
    patch({ computed: { op: 'formula', expression: text.slice(0, 160) } })
  }
  const amounts = fields.filter((f) => f !== field && f.type === 'number' && !f.visibleIf)
  const numbers = fields.filter((f) => f !== field && f.type === 'number' && !f.visibleIf && !f.computed)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto">Form tasarımcısı</b>
        <Button
          size="sm"
          disabled={!undo.length}
          onClick={() => {
            update(undo.at(-1)!)
            remember(undo.slice(0, -1))
          }}
        >
          <Undo2 size={14} />
          Geri al
        </Button>
        <Button size="sm" onClick={() => resize(!narrow)}>
          {narrow ? 'Geniş ekran' : 'Telefon'}
        </Button>
        <Button size="sm" onClick={() => toggle(!preview)}>
          {preview ? <Pencil size={14} /> : <Eye size={14} />}
          {preview ? 'Düzenle' : 'Formu dene'}
        </Button>
      </div>
      <div className={preview ? '' : 'grid items-start gap-4 lg:grid-cols-[160px_1fr_280px]'}>
        {!preview && (
          <aside className="flex flex-wrap gap-1 lg:flex-col">
            <h3 className="mb-2 w-full font-medium">Araç kutusu</h3>
            {(Object.keys(tools) as FormFieldType[]).map((type) => (
              <button
                type="button"
                draggable
                key={type}
                className="flex cursor-grab items-center gap-2 rounded-md border border-(--border) bg-(--surface) p-2 text-left hover:border-(--border-hover)"
                onDragStart={(e) => e.dataTransfer.setData('application/istra-type', type)}
                onClick={() => add(type)}
              >
                <GripVertical size={14} className="text-(--fg-2)" />
                {tools[type]}
              </button>
            ))}
          </aside>
        )}
        <div
          className={
            'mx-auto min-h-80 w-full min-w-0 space-y-3 rounded-lg border border-(--border) bg-(--bg) p-4 ' +
            (narrow ? 'max-w-[320px]' : 'max-w-4xl')
          }
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            if (!preview) drop(e, fields.length)
          }}
        >
          {preview && <FormTabs names={pages.names} current={pages.current} choose={selectTab} />}
          <div className={'grid gap-3 ' + (narrow ? 'grid-cols-1' : 'grid-cols-2')}>
            {fields.map((f, i) =>
              preview && !pages.items.includes(f) ? null : (
                <div className={'min-w-0 ' + (f.half && !narrow ? '' : 'col-span-full')} key={f.draftId}>
                  {f.section && f.section !== fields[i - 1]?.section && (
                    <p className="mb-2 font-medium">{f.section}</p>
                  )}
                  {preview ? (
                    <FieldControl
                      fields={fields}
                      field={{ ...f, required: isRequired(f, fields, values) }}
                      value={values[f.key] ?? ''}
                      error={errors?.[f.key]}
                      computedValue={computedFormFieldValue(f, values, fields)}
                      onChange={(v) => {
                        fill({ ...values, [f.key]: v })
                        validate(undefined)
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="w-full cursor-grab rounded-md border border-(--border) bg-(--surface) p-3 text-left hover:border-(--border-hover) aria-pressed:border-(--accent)"
                      draggable
                      aria-pressed={field === f}
                      onDragStart={(e) => e.dataTransfer.setData('application/istra-field', f.draftId)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => drop(e, i)}
                      onClick={() => select(f.draftId)}
                    >
                      <span className="flex items-center gap-2">
                        <GripVertical size={14} />
                        <b className="truncate">
                          {f.label}
                          {f.required ? ' *' : ''}
                        </b>
                      </span>
                      <span className="mt-1 block truncate text-xs text-(--fg-2)">
                        {tools[f.type]} / @{f.key}
                        {f.tab ? ' / ' + f.tab : ''}
                        {f.fill ? ' / SQL' : ''}
                        {f.visibleIf || f.requiredAbove ? ' / Koşullu' : ''}
                      </span>
                    </button>
                  )}
                </div>
              ),
            )}
          </div>
          {!preview ? (
            <p className="rounded-md border border-dashed border-(--border) p-3 text-center text-xs text-(--fg-2)">
              Alanı buraya sürükleyin veya araç kutusundan seçin.
            </p>
          ) : (
            <>
              {fields.some((f) => f.type === 'lookup') && (
                <p>SQL listeleri yayımlanan formda canlı veri kullanır.</p>
              )}
              <Button onClick={() => validate(validateFormValues(fields, values))}>Alanları doğrula</Button>
              {errors && !Object.keys(errors).length && (
                <p role="status">Form geçerli. Deneme verileri kaydedilmedi.</p>
              )}
            </>
          )}
        </div>
        {!preview && field && (
          <aside className="grid gap-3">
            <div className="flex items-center gap-1">
              <b className="mr-auto">Özellikler</b>
              <Button
                size="sm"
                disabled={!index}
                aria-label="Yukarı taşı"
                onClick={() => move(index, index - 1)}
              >
                <ArrowUp size={14} />
              </Button>
              <Button
                size="sm"
                disabled={index === fields.length - 1}
                aria-label="Aşağı taşı"
                onClick={() => move(index, index + 1)}
              >
                <ArrowDown size={14} />
              </Button>
              <Button
                size="sm"
                aria-label="Alanı kopyala"
                onClick={() => add(field.type, index + 1, field)}
              >
                <Copy size={14} />
              </Button>
              <Button
                size="sm"
                aria-label="Alanı sil"
                onClick={() => change(fields.filter((f) => f !== field))}
              >
                <Trash2 size={14} />
              </Button>
            </div>
            <label className={label}>
              Alan etiketi
              <input
                className={inputClass()}
                value={field.label}
                onChange={(e) => patch({ label: e.target.value })}
              />
            </label>
            <label className={label}>
              Değişken adı
              <input
                className={inputClass()}
                value={field.key}
                onChange={(e) => patch({ key: e.target.value })}
              />
            </label>
            <label className={label}>
              Sekme
              <input
                className={inputClass()}
                placeholder="Genel"
                maxLength={60}
                value={field.tab ?? ''}
                onChange={(e) => patch({ tab: e.target.value })}
              />
            </label>
            {!field.computed &&
              ['text', 'textarea', 'number', 'email', 'tel'].includes(field.type) &&
              (lookups.length > 0 || field.fill) && (
                <>
                  <label className={label}>
                    Otomatik doldur
                    <select
                      className={inputClass()}
                      value={field.fill?.from ?? ''}
                      onChange={(e) =>
                        patch({
                          fill: e.target.value ? { from: e.target.value, column: '$label' } : undefined,
                        })
                      }
                    >
                      <option value="">Kullanıcı girsin</option>
                      {lookups.map((f) => (
                        <option key={f.draftId} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {field.fill && (
                    <label className={label}>
                      Kaynak sütun
                      <select
                        className={inputClass()}
                        value={field.fill.column}
                        onChange={(e) =>
                          patch({ fill: { from: field.fill!.from, column: e.target.value } })
                        }
                      >
                        <option value="$label">Görünen metin</option>
                        <option value="$value">Kayıt kodu</option>
                        {selectedSource?.extra?.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}
            <label className={label}>
              Bölüm
              <input
                className={inputClass()}
                value={field.section ?? ''}
                onChange={(e) => patch({ section: e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => patch({ required: e.target.checked, requiredAbove: undefined })}
              />{' '}
              Zorunlu
            </label>
            {!field.required && !field.computed && !!(amounts.length || field.requiredAbove) && (
              <>
                <label className={label}>
                  Koşullu zorunluluk
                  <select
                    className={inputClass()}
                    value={field.requiredAbove?.key ?? ''}
                    onChange={(e) =>
                      patch({
                        requiredAbove: e.target.value
                          ? { key: e.target.value, threshold: field.requiredAbove?.threshold ?? 0 }
                          : undefined,
                      })
                    }
                  >
                    <option value="">İsteğe bağlı</option>
                    {amounts.map((a) => (
                      <option key={a.draftId} value={a.key}>
                        {a.label} sınırı aşınca
                      </option>
                    ))}
                  </select>
                </label>
                {field.requiredAbove && (
                  <label className={label}>
                    Sınır değeri
                    <input
                      className={inputClass()}
                      type="number"
                      min={0}
                      step="any"
                      value={field.requiredAbove.threshold}
                      onChange={(e) =>
                        patch({
                          requiredAbove: {
                            key: field.requiredAbove!.key,
                            threshold: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                )}
              </>
            )}
            <label>
              <input
                type="checkbox"
                checked={!!field.half}
                onChange={(e) => patch({ half: e.target.checked })}
              />{' '}
              Yarım genişlik
            </label>
            {field.type === 'grid' && (
              <GridStudio key={field.draftId} field={field} sources={sources} patch={patch} />
            )}
            {field.type === 'number' && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={!!field.money}
                    onChange={(e) => patch({ money: e.target.checked })}
                  />{' '}
                  Para tutarı (₺)
                </label>
                {!field.visibleIf &&
                  !field.fill &&
                  !field.requiredAbove &&
                  (!field.computed || field.computed.op === 'sumLines') &&
                  !!(tables.length || field.computed) && (
                    <label className={label}>
                      Tablo toplamı
                      <select
                        className={inputClass()}
                        value={
                          field.computed
                            ? JSON.stringify([
                                ...field.computed.operands,
                                ...(field.computed.column ? [field.computed.column] : []),
                              ])
                            : ''
                        }
                        onChange={(e) => {
                          const [key, column] = e.target.value ? JSON.parse(e.target.value) : []
                          patch({
                            computed: key ? { op: 'sumLines', operands: [key], column } : undefined,
                            money: true,
                          })
                        }}
                      >
                        <option value="">Hesaplama yok</option>
                        {tables.map((source) => (
                          <option key={source.value} value={source.value}>
                            {source.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                {!field.visibleIf &&
                  !field.fill &&
                  !field.requiredAbove &&
                  (!field.computed || field.computed.op === 'multiply') &&
                  (numbers.length >= 2 || field.computed) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!field.computed}
                        onChange={(e) =>
                          patch({
                            computed: e.target.checked
                              ? { op: 'multiply', operands: [numbers[0].key, numbers[1].key] }
                              : undefined,
                          })
                        }
                      />{' '}
                      Çarpım ile hesapla
                    </label>
                  )}
                {!field.visibleIf &&
                  !field.fill &&
                  !field.requiredAbove &&
                  (!field.computed || field.computed.op === 'formula') && (
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={field.computed?.op === 'formula'}
                        onChange={(e) =>
                          e.target.checked
                            ? setExpression(sourcesForFormula.at(-1)?.key ?? '')
                            : patch({ computed: undefined })
                        }
                      />
                      Formülle hesapla
                    </label>
                  )}
                {field.computed?.op === 'formula' && (
                  <div className="space-y-2">
                    <label className={label}>
                      Alan formülü
                      <textarea
                        className={textareaClass() + ' font-mono'}
                        rows={3}
                        maxLength={160}
                        placeholder="(tutar - indirim) * 1,20"
                        value={expression}
                        onChange={(e) => setExpression(e.target.value)}
                      />
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {['+', '-', '*', '/', '(', ')'].map((op) => (
                        <Button
                          size="sm"
                          key={op}
                          onClick={() => setExpression(expression + ' ' + op + ' ')}
                        >
                          {op}
                        </Button>
                      ))}
                    </div>
                    <p className="text-xs text-(--fg-2)">
                      Önceki sayısal alanları kullanın. Boş bırakılan isteğe bağlı sayılar sıfır kabul
                      edilir.
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {sourcesForFormula.map((f) => (
                        <Button
                          key={f.key}
                          size="sm"
                          className="max-w-full"
                          onClick={() => setExpression(expression + f.key)}
                        >
                          <span className="truncate">
                            {f.label} / {f.key}
                          </span>
                        </Button>
                      ))}
                    </div>
                    <p className="text-xs text-(--rejected)">{formulaIssue(fields, field)}</p>
                  </div>
                )}
                {field.computed?.op === 'multiply' &&
                  field.computed.operands.map((key, i) => (
                    <select
                      aria-label={'Çarpan ' + (i + 1)}
                      className={inputClass()}
                      value={key}
                      key={i}
                      onChange={(e) => {
                        if (field.computed?.op !== 'multiply') return
                        const operands = field.computed.operands.slice() as [string, string]
                        operands[i] = e.target.value
                        patch({ computed: { op: 'multiply', operands } })
                      }}
                    >
                      {numbers.map((n) => (
                        <option key={n.draftId} value={n.key}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                  ))}
              </>
            )}
            {(field.type === 'select' || field.type === 'multi') && (
              <label className={label}>
                Seçenekler (satır başına bir seçenek)
                <textarea
                  className={textareaClass()}
                  value={field.choices?.join('\n') ?? ''}
                  onChange={(e) => patch({ choices: e.target.value.split('\n') })}
                />
              </label>
            )}
            {field.type === 'lookup' ? (
              <label className={label}>
                SQL listesi
                <select
                  className={inputClass()}
                  value={field.lookupId ?? ''}
                  onChange={(e) => patch({ lookupId: e.target.value })}
                >
                  <option value="">Seçin</option>
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {message}
              </label>
            ) : (
              !field.computed &&
              !!(controllers.length || field.visibleIf) && (
                <>
                  <label className={label}>
                    Görünürlük
                    <select
                      className={inputClass()}
                      value={field.visibleIf?.key ?? ''}
                      onChange={(e) => {
                        const c = controllers.find((f) => f.key === e.target.value)
                        patch({
                          visibleIf: c
                            ? { key: c.key, value: c.type === 'checkbox' ? 'yes' : (c.choices?.[0] ?? '') }
                            : undefined,
                        })
                      }}
                    >
                      <option value="">Her zaman göster</option>
                      {controllers.map((c) => (
                        <option key={c.draftId} value={c.key}>
                          {c.label} seçimine bağlı
                        </option>
                      ))}
                    </select>
                  </label>
                  {parent?.type === 'select' && (
                    <label className={label}>
                      Bu değerde göster
                      <select
                        className={inputClass()}
                        value={field.visibleIf?.value}
                        onChange={(e) => patch({ visibleIf: { key: parent.key, value: e.target.value } })}
                      >
                        {parent.choices?.map((v, i) => (
                          <option key={i}>{v}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
