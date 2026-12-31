import { translatedFields } from '../../domain/captions'
import { english } from '../../lib/i18n'
import { EnglishInput } from './EnglishInput'
import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  Monitor,
  Smartphone,
  Tablet,
  ClipboardPaste,
  Scissors,
  Pencil,
  Trash2,
  Undo2,
  Redo2,
} from 'lucide-react'
import type { StudioTool } from './studioFields'
import { StructuredProperties } from './StructuredProperties'
import { AccessEditor, EventEditor } from './FormBehavior'
import type { FormField, Role } from '../../domain/types'
import { computedFormFieldValue, isRequired, validateFormValues } from '../../domain/engine'
import { FieldRuleEditor } from './FieldRuleEditor'
import { GridStudio } from './GridStudio'
import { numeric } from '../../domain/grid'
import { FormTabs } from '../requests/FormTabs'
import type { SavedLookup } from '../../domain/lookup'
import { formulaSources, formulaIssue, formPages } from '../../domain/fields'
import { api } from '../../domain/client'
import { FieldControl } from '../requests/NewRequestPanel'
import { Button } from '../ui/Button'
import { inputClass, textareaClass } from '../ui/controls'

import { FormLayout } from '../requests/FormLayout'
import { StudioCanvas } from './StudioCanvas'
import { StudioPalette } from './StudioPalette'
import { WidgetOptions } from './WidgetOptions'
import { WidthControl } from './FieldWidth'
import { useStudioFields } from './useStudioFields'

const devices = [
  { name: 'desktop', title: 'Masaüstü', Icon: Monitor, size: 'max-w-4xl' },
  { name: 'tablet', title: 'Tablet', Icon: Tablet, size: 'max-w-[720px]' },
  { name: 'phone', title: 'Telefon', Icon: Smartphone, size: 'max-w-[360px]' },
] as const

type Field = FormField & { draftId: string }
const label = 'grid gap-1 text-xs text-(--fg-2)'
const tools: Record<StudioTool, string> = {
  text: 'Metin',
  masked: 'Maskeli giriş',
  textarea: 'Uzun metin',
  number: 'Sayı',
  date: 'Tarih',
  dateRange: 'Tarih aralığı',
  time: 'Saat',
  email: 'E-posta',
  tel: 'Telefon',
  radio: 'Tekli seçim',
  url: 'Web adresi',
  checkbox: 'Onay kutusu',
  select: 'Seçim listesi',
  multi: 'Çoklu seçim',
  lookup: 'SQL listesi',
  lines: 'Detay tablosu',
  grid: 'Veri tablosu',
  search: 'Aramalı liste',
  tags: 'Etiket seçimi',
  buttons: 'Seçim düğmeleri',
  switch: 'Açma kapama anahtarı',
  rating: 'Yıldız puanı',
  range: 'Yüzde kaydırıcısı',
  stepper: 'Artırmalı sayı',
  scan: 'Barkod ve QR okuyucu',
  attachment: 'Dosya ve PDF',
  signature: 'El imzası',
}

export function FormStudio({ fields, update, roles }: { roles:Role[]; fields: Field[]; update: (fields: Field[]) => void }) {
  const [preview, toggle] = useState(false)
  const [device, resize] = useState<(typeof devices)[number]['name']>('desktop')
  const [values, fill] = useState<Record<string, string>>({})
  const [errors, validate] = useState<Record<string, string>>()
  const [sources, list] = useState<SavedLookup[]>([])
  const [tab, selectTab] = useState('')
  const [previewEn,setPreviewEn]=useState(english)
  const shown=translatedFields(fields,preview && previewEn)
  const pages = formPages(shown, values, tab)
  const [message, notify] = useState('')
  const studio = useStudioFields(
    fields,
    (next) => {
      update(next)
      validate(undefined)
    },
    tools,
  )
  const { field, selected, patch } = studio
  const multiple = selected.length > 1
  useEffect(() => {
    api('studio/sources')
      .then((data) => list(data.lookups))
      .catch((e) => notify(e.message))
  }, [])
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
    <div
      className="space-y-3"
      onDragEnd={() => studio.indicate(undefined)}
      onKeyDown={preview ? undefined : studio.shortcuts}
    >
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto">Form tasarımcısı</b>
        {preview ? (
          <div className="flex gap-1" role="group" aria-label="Önizleme boyutu">
            {devices.map(({ name, title, Icon }) => (
              <Button
                key={name}
                size="sm"
                variant={name === device ? 'secondary' : 'ghost'}
                aria-pressed={name === device}
                aria-label={title}
                title={title}
                onClick={() => resize(name)}
              >
                <Icon size={15} />
                {title}
              </Button>
            ))}
          </div>
        ) : (
          <>
            <Button
              size="sm"
              title="Geri al (Ctrl+Z)"
              aria-label="Geri al"
              disabled={!studio.canUndo}
              onClick={() => studio.restore(false)}
            >
              <Undo2 size={14} />
            </Button>
            <Button
              size="sm"
              title="Yinele (Ctrl+Y)"
              aria-label="Yinele"
              disabled={!studio.canRedo}
              onClick={() => studio.restore(true)}
            >
              <Redo2 size={14} />
            </Button>
            <Button
              size="sm"
              title="Kes (Ctrl+X)"
              aria-label="Alanı kes"
              disabled={!field}
              onClick={() => studio.copy(true)}
            >
              <Scissors size={14} />
            </Button>
            <Button
              size="sm"
              title="Kopyala (Ctrl+C)"
              aria-label="Alanı kopyala"
              disabled={!field}
              onClick={() => studio.copy()}
            >
              <Copy size={14} />
            </Button>
            <Button
              size="sm"
              title="Seçimin sonrasına yapıştır (Ctrl+V)"
              disabled={!studio.clip}
              onClick={studio.paste}
            >
              <ClipboardPaste size={14} />
              Yapıştır
            </Button>
          </>
        )}
        <Button size="sm" onClick={() => toggle(!preview)}>
          {preview ? <Pencil size={14} /> : <Eye size={14} />}
          {preview ? 'Düzenle' : 'Formu dene'}
        </Button>
      </div>
      {!preview && studio.notice && (
        <p role="status" className="text-xs text-(--fg-2)">
          {studio.notice}
        </p>
      )}
      {preview ? (
        <div
          className={
            'mx-auto min-h-80 w-full min-w-0 space-y-4 rounded-lg border border-(--border) bg-(--bg) p-4 ' +
            devices.find((d) => d.name === device)?.size
          }
        >
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={previewEn} onChange={e=>{setPreviewEn(e.target.checked);validate(undefined)}}/>
            İngilizce önizleme
          </label>
          <FormTabs names={pages.names} current={pages.current} choose={selectTab} />
          <FormLayout
            fields={shown.filter((f) => pages.items.includes(f))}
            identity={(f) => f.draftId}
            errors={errors}
          >
            {(f) => (
              <FieldControl
                fields={shown}
                field={{ ...f, required: isRequired(f, fields, values) }}
                value={values[f.key] ?? ''}
                error={errors?.[f.key]}
                computedValue={computedFormFieldValue(f, values, fields)}
                onChange={(v) => {
                  fill({ ...values, [f.key]: v })
                  validate(undefined)
                }}
              />
            )}
          </FormLayout>
          {fields.some((f) => f.type === 'lookup') && (
            <p>SQL listeleri yayımlanan formda canlı veri kullanır.</p>
          )}
          <Button
            onClick={() => {
              const issues = validateFormValues(shown, values)
              validate(issues)
              const invalid = fields.find((f) => issues[f.key])
              if (invalid) selectTab(invalid.tab || 'Genel')
            }}
          >
            Alanları doğrula
          </Button>
          {errors && !Object.keys(errors).length && (
            <p role="status">Form geçerli. Deneme verileri kaydedilmedi.</p>
          )}
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[184px_minmax(0,1fr)_280px]">
          <StudioPalette
            fields={fields}
            selected={selected}
            choose={studio.choose}
            add={studio.add}
            tools={tools}
          />
          <StudioCanvas fields={fields} studio={studio} tools={tools} />
          {field && (
            <aside
              aria-label="Alan özellikleri"
              className="grid min-w-0 grid-cols-1 gap-3 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-17rem)] lg:overflow-auto lg:pr-1"
            >
              <div className="flex items-center gap-1">
                <b className="mr-auto">{multiple ? selected.length + ' alan' : 'Özellikler'}</b>
                <Button
                  size="sm"
                  disabled={studio.first === 0}
                  aria-label="Yukarı taşı"
                  onClick={() => studio.nudge(true)}
                >
                  <ArrowUp size={14} />
                </Button>
                <Button
                  size="sm"
                  disabled={studio.last === fields.length - 1}
                  aria-label="Aşağı taşı"
                  onClick={() => studio.nudge(false)}
                >
                  <ArrowDown size={14} />
                </Button>
                <Button size="sm" aria-label="Alanı sil" onClick={studio.remove}>
                  <Trash2 size={14} />
                </Button>
              </div>
              <WidthControl fields={selected} patch={patch} />
              {multiple ? (
                <>
                  {(['tab', 'section'] as const).map((key) => {
                    const mixed = selected.some((f) => (f[key] ?? '') !== (field[key] ?? ''))
                    return (
                      <label className={label} key={key}>
                        {key === 'tab' ? 'Sekme' : 'Bölüm'}
                        <input
                          className={inputClass()}
                          maxLength={key === 'tab' ? 60 : 200}
                          placeholder={mixed ? 'Farklı değerler' : ''}
                          value={mixed ? '' : (field[key] ?? '')}
                          onChange={(e) => patch({ [key]: e.target.value })}
                        />
                      </label>
                    )
                  })}
                  <p className="text-xs text-(--fg-2)">
                    Buradaki değişiklikler seçili alanların tümüne uygulanır.
                  </p>
                </>
              ) : (
                <>
                  <label className={label}>
                    Alan etiketi
                    <input
                      className={inputClass()}
                      value={field.label}
                      onChange={(e) => patch({ label: e.target.value })}
                    />
                  </label>
                  <details className="space-y-2 text-xs text-(--fg-2)">
                    <summary className="cursor-pointer">İngilizce metinler</summary>
                    <EnglishInput label="İngilizce etiket" max={200} fallback={field.label} value={field.labelEn} change={labelEn=>patch({labelEn})}/>
                    <EnglishInput label="İngilizce yardım" max={300} fallback={field.help} value={field.helpEn} change={helpEn=>patch({helpEn})}/>
                    <EnglishInput label="İngilizce yer tutucu" max={200} fallback={field.placeholder} value={field.placeholderEn} change={placeholderEn=>patch({placeholderEn})}/>
                    <p>Boş bırakılan metinler için varsayılan dil kullanılır.</p>
                  </details>
                  <WidgetOptions field={field} tools={tools} patch={patch} changeType={studio.changeType}/>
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
                  <AccessEditor item={field} patch={patch} roles={roles}/>
                  <EventEditor field={field} fields={fields} patch={patch}/>
                  <StructuredProperties field={field} fields={fields} patch={patch} />
                  {!field.mask &&
                    !field.computed &&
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
                                reviewIf: undefined,
                                fill: e.target.value
                                  ? { from: e.target.value, column: '$label' }
                                  : undefined,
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
                      onChange={(e) =>
                        patch({
                          required: e.target.checked,
                          requiredAbove: undefined,
                          requiredIf: undefined,
                        })
                      }
                    />{' '}
                    Zorunlu
                  </label>
                  {!field.required &&
                    !field.computed &&
                    !field.requiredIf &&
                    !!(amounts.length || field.requiredAbove) && (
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
                  {!field.required && !field.requiredAbove && (
                    <FieldRuleEditor
                      field={field}
                      fields={fields}
                      kind="requiredIf"
                      change={(requiredIf) => patch({ requiredIf })}
                    />
                  )}
                  {field.type === 'grid' && (
                    <GridStudio roles={roles} key={field.draftId} field={field} sources={sources} patch={patch} />
                  )}
                  {field.type === 'number' && !['range','rating'].includes(field.widget??'') && (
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
                        !field.requiredIf &&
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
                        !field.requiredIf &&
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
                        !field.requiredIf &&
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
                  {(field.type === 'select' || field.type === 'radio' || field.type === 'multi') && (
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
                  ) : null}
                  <FieldRuleEditor
                    field={field}
                    fields={fields}
                    kind="visibleIf"
                    change={(visibleIf) => patch({ visibleIf })}
                  />
                  <FieldRuleEditor
                    field={field}
                    fields={fields}
                    kind="reviewIf"
                    change={(reviewIf) => patch({ reviewIf })}
                  />
                  <label className={label}>
                    Yardım metni
                    <textarea
                      className={textareaClass()}
                      rows={2}
                      maxLength={300}
                      value={field.help ?? ''}
                      onChange={(e) => patch({ help: e.target.value })}
                    />
                  </label>
                  {!field.computed &&
                    !field.fill &&
                    ['text', 'textarea', 'number', 'email', 'tel', 'url'].includes(field.type) && (
                      <label className={label}>
                        Yer tutucu
                        <input
                          className={inputClass()}
                          maxLength={200}
                          value={field.placeholder ?? ''}
                          onChange={(e) => patch({ placeholder: e.target.value })}
                        />
                      </label>
                    )}
                </>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  )
}
