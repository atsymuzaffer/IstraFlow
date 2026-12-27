import { useEffect, useState } from 'react'
import { TableUsage } from '../components/sources/TableUsage'
import { Database, Plus, Trash2 } from 'lucide-react'
import type {
  Column,
  DataConnection,
  Lookup,
  LookupFilter,
  LookupOption,
  SavedLookup,
} from '../domain/lookup'
import { api } from '../domain/client'
import { ViewHeader } from '../components/shell/ViewHeader'
import { inputClass } from '../components/ui/controls'
import { Button } from '../components/ui/Button'

const panel = 'min-w-0 space-y-3 rounded-lg border border-(--border) bg-(--bg-sidebar) p-4'
const label = 'grid min-w-0 gap-1 text-xs text-(--fg-2)'
const operators = {
  eq: 'Eşit',
  ne: 'Farklı',
  lt: 'Küçük',
  gt: 'Büyük',
  contains: 'İçerir',
  user: 'Oturum kimliği',
  branch: 'Şubem',
  department: 'Departmanım',
  selection: 'Form alanı',
}
function empty(s: DataConnection): Lookup {
  return {
    name: '',
    connection: s.id,
    table: s.tables[0],
    join: undefined,
    extra: [],
    valueColumn: '',
    labelColumn: '',
    filters: [],
    limit: 100,
    descending: false,
  }
}

export function SourcesView() {
  const [sources, list] = useState<DataConnection[]>([])
  const [saved, store] = useState<SavedLookup[]>([])
  const [draft, edit] = useState<Lookup>()
  const [schema, show] = useState<Column[]>([])
  const [joined, setJoined] = useState<Column[]>([])
  const [rows, preview] = useState<LookupOption[]>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [message, notify] = useState('')
  const source = sources.find((s) => s.id === draft?.connection)
  const connection = draft?.connection
  const table = draft?.table
  const related = draft?.join?.table
  useEffect(() => {
    api('studio/sources')
      .then(({ connections, lookups }) => {
        list(connections)
        store(lookups)
        edit(empty(connections[0]))
      })
      .catch((e) => fail(e.message))
  }, [])
  useEffect(() => {
    if (!connection || !table) return
    let active = true
    api('studio/columns?' + new URLSearchParams({ connection, table }))
      .then((data: Column[]) => {
        if (!active) return
        if (!data.length) return fail('Sütun bulunamadı.')
        show(data)
        edit(
          (p) =>
            p && {
              ...p,
              valueColumn: p.valueColumn || data[0].name,
              labelColumn: p.join ? p.labelColumn : p.labelColumn || (data[1] ?? data[0]).name,
            },
        )
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [connection, table])
  useEffect(() => {
    if (!connection || !related) return
    let active = true
    api('studio/columns?' + new URLSearchParams({ connection, table: related }))
      .then((data: Column[]) => {
        if (!active) return
        if (!data.length) return fail('İlişkili tabloda sütun bulunamadı.')
        setJoined(data)
        edit((p) =>
          p?.join && p.join.table === related && p.connection === connection
            ? {
                ...p,
                join: { ...p.join, foreign: p.join.foreign || data[0].name },
                labelColumn: p.labelColumn || (data[1] ?? data[0]).name,
              }
            : p,
        )
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [connection, related])
  function change(patch: Partial<Lookup>) {
    if (!draft) return
    if ((patch.table && patch.table !== table) || (patch.connection && patch.connection !== connection))
      show([])
    if (
      ('join' in patch && patch.join?.table !== related) ||
      (patch.connection && patch.connection !== connection)
    )
      setJoined([])
    edit({ ...draft, ...patch })
    preview(undefined)
    fail('')
    notify('')
  }
  async function submit(save: boolean) {
    if (!draft || busy) return
    fail('')
    notify('')
    wait(true)
    try {
      if (save) {
        const result = await api('studio/sources', draft)
        store([...saved, result])
        notify('Liste kaydedildi. Form tasarımında SQL listesi alanını seçin.')
      } else preview(await api('studio/preview', { ...draft, name: draft.name || 'Önizleme' }))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  // Preserve existing mappings when the database changes. The designer must
  // explicitly replace any removed column before previewing or saving.
  const missing = (list: Column[], keys: string[]) => [
    ...new Set(keys.filter((key) => key && !list.some((c) => c.name === key))),
  ]
  const missingBase = draft
    ? missing(schema, [
        draft.valueColumn,
        draft.join?.local ?? draft.labelColumn,
        ...(draft.extra ?? []),
        ...draft.filters.map((f) => f.column),
      ])
    : []
  const missingJoined = draft?.join ? missing(joined, [draft.join.foreign, draft.labelColumn]) : []
  const absent = [...missingBase, ...missingJoined]
  const ready = !!schema.length && (!related || !!joined.length) && !absent.length
  const columnOptions = (list: Column[]) =>
    list.map((c) => (
      <option key={c.name} value={c.name}>
        {c.name} ({c.type})
      </option>
    ))
  const absentOptions = (names: string[]) =>
    names.map((name) => (
      <option key={name} value={name} disabled>
        {name} (bulunamadı)
      </option>
    ))
  const columns = [...absentOptions(missingBase), ...columnOptions(schema)]
  const relatedColumns = [...absentOptions(missingJoined), ...columnOptions(joined)]
  const join = draft?.join
  return (
    <>
      <ViewHeader title="Veri kaynakları" />
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {error && (
          <p className="mb-3 text-(--rejected)" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="mb-3 text-(--approved)" role="status">
            {message}
          </p>
        )}
        {draft && source && (
          <fieldset
            disabled={busy}
            className="mx-auto grid max-w-6xl items-start gap-4 lg:grid-cols-[1fr_2fr]"
          >
            <div className={panel}>
              <h2 className="flex items-center gap-2 font-semibold">
                <Database size={16} />
                Bağlantı
              </h2>
              <label className={label}>
                Sunucudaki kaynak
                <select
                  value={source.id}
                  className={inputClass()}
                  onChange={(e) => change(empty(sources.find((s) => s.id === e.target.value)!))}
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} / {s.driver}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Tablo veya görünüm
                <select
                  value={table}
                  className={inputClass()}
                  onChange={(e) =>
                    change({
                      table: e.target.value,
                      join: undefined,
                      extra: [],
                      filters: [],
                      valueColumn: '',
                      labelColumn: '',
                    })
                  }
                >
                  {source.tables.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-(--fg-2)">
                {schema.length ? 'Bağlantı doğrulandı' : 'Sütunlar bekleniyor'} /{' '}
                {source.writable.includes(draft.table) ? 'SQL yazma açık' : 'Salt okunur'}
              </p>
              <TableUsage
                key={JSON.stringify([source.id, draft.table, saved.length])}
                connection={source.id}
                table={draft.table}
                lock={wait}
                refresh={(data) => {
                  if (JSON.stringify(data) !== JSON.stringify(schema)) {
                    show(data)
                    preview(undefined)
                    notify('')
                  }
                  fail('')
                }}
              />
              <h3 className="border-t border-(--border) pt-3 font-semibold">Kayıtlı listeler</h3>
              {!saved.length && (
                <p className="text-xs text-(--fg-2)">İlk listeyi sağdaki alanlarla oluşturun.</p>
              )}
              {saved.map((s) => (
                <button
                  className="block w-full rounded-md bg-(--surface) p-2 text-left"
                  key={s.id}
                  onClick={() => {
                    const copy: Partial<SavedLookup> = { ...s }
                    delete copy.id
                    change({ ...copy, extra: s.extra ?? [], join: s.join, name: s.name + ' kopyası' })
                  }}
                >
                  {s.name}
                  <small className="block text-(--fg-2)">
                    {s.connection} / {s.table}
                  </small>
                </button>
              ))}
            </div>
            <div className="min-w-0 space-y-4">
              <div className={panel}>
                <h2 className="font-semibold">Form için seçim listesi</h2>
                {!!absent.length && !!schema.length && (!related || !!joined.length) && (
                  <p role="alert" className="text-xs text-(--pending)">
                    Sütun eşlemesini güncelleyin · {absent.join(', ')}
                  </p>
                )}
                <label className={label}>
                  Liste adı
                  <input
                    className={inputClass()}
                    maxLength={128}
                    placeholder="Örn. Aktif departmanlar"
                    value={draft.name}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                <label className={label}>
                  İlişkili tablo
                  <select
                    className={inputClass()}
                    disabled={!schema.length}
                    value={related ?? ''}
                    onChange={(e) => {
                      const target = e.target.value
                      change({
                        join: target ? { table: target, local: schema[0].name, foreign: '' } : undefined,
                        labelColumn: target ? '' : (schema[1] ?? schema[0]).name,
                      })
                    }}
                  >
                    <option value="">Yalnızca ana tablo</option>
                    {source.tables
                      .filter((t) => t !== table)
                      .map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                  </select>
                </label>
                {join && (
                  <div className="rounded-md border border-(--border) p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className={label}>
                        Ana tablodaki anahtar
                        <select
                          className={inputClass()}
                          value={join.local}
                          onChange={(e) => change({ join: { ...join, local: e.target.value } })}
                        >
                          {columns}
                        </select>
                      </label>
                      <label className={label}>
                        İlişkili anahtar
                        <select
                          className={inputClass()}
                          value={join.foreign}
                          onChange={(e) => change({ join: { ...join, foreign: e.target.value } })}
                        >
                          {relatedColumns}
                        </select>
                      </label>
                    </div>
                    <p className="mt-2 text-xs text-(--fg-2)">
                      Yalnızca eşleşen satırlar listelenir. Kod {table} tablosundan, metin {join.table}{' '}
                      tablosundan gelir.
                    </p>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>
                    Kaydedilecek değer
                    <select
                      className={inputClass()}
                      value={draft.valueColumn}
                      onChange={(e) => change({ valueColumn: e.target.value })}
                    >
                      {columns}
                    </select>
                  </label>
                  <label className={label}>
                    Gösterilecek metin
                    <select
                      className={inputClass()}
                      value={draft.labelColumn}
                      onChange={(e) => change({ labelColumn: e.target.value })}
                    >
                      {join ? relatedColumns : columns}
                    </select>
                  </label>
                  <label className={label}>
                    Sıralama
                    <select
                      className={inputClass()}
                      value={+draft.descending}
                      onChange={(e) => change({ descending: !!Number(e.target.value) })}
                    >
                      <option value="0">A’dan Z’ye</option>
                      <option value="1">Z’den A’ya</option>
                    </select>
                  </label>
                  <label className={label}>
                    Satır sınırı
                    <input
                      className={inputClass()}
                      type="number"
                      min={1}
                      max={500}
                      value={draft.limit}
                      onChange={(e) => change({ limit: Number(e.target.value) })}
                    />
                  </label>
                </div>
                <fieldset className="space-y-2">
                  <legend className="font-medium">Otomatik doldurma sütunları</legend>
                  <p className="text-xs text-(--fg-2)">
                    Form ve tablo alanlarına aktarılabilecek en fazla 8 ek sütun seçin. Yalnızca bu alanları
                    görmeye yetkili kişilerle paylaşın.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {missingBase
                      .filter((name) => draft.extra?.includes(name))
                      .map((name) => (
                        <label className="text-xs text-(--pending)" key={name}>
                          <input
                            type="checkbox"
                            checked
                            onChange={() => change({ extra: draft.extra?.filter((key) => key !== name) })}
                          />{' '}
                          {name} (bulunamadı)
                        </label>
                      ))}
                    {schema.map((c) => (
                      <label className="text-xs" key={c.name}>
                        <input
                          type="checkbox"
                          checked={!!draft.extra?.includes(c.name)}
                          disabled={!draft.extra?.includes(c.name) && (draft.extra?.length ?? 0) >= 8}
                          onChange={(e) =>
                            change({
                              extra: e.target.checked
                                ? [...(draft.extra ?? []), c.name]
                                : draft.extra?.filter((v) => v !== c.name),
                            })
                          }
                        />{' '}
                        {c.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="flex justify-between">
                  <h3 className="font-medium">Filtreler</h3>
                  <Button
                    size="sm"
                    disabled={!schema.length || draft.filters.length >= 6}
                    onClick={() =>
                      change({
                        filters: [
                          ...draft.filters,
                          { column: draft.valueColumn, operator: 'eq', value: '' },
                        ],
                      })
                    }
                  >
                    <Plus size={14} />
                    Filtre ekle
                  </Button>
                </div>
                {draft.filters.map((f, i) => {
                  const update = (p: Partial<LookupFilter>) =>
                    change({ filters: draft.filters.map((v, j) => (i === j ? { ...v, ...p } : v)) })
                  return (
                    <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]" key={i}>
                      <select
                        aria-label="Filtre sütunu"
                        className={inputClass()}
                        value={f.column}
                        onChange={(e) => update({ column: e.target.value })}
                      >
                        {columns}
                      </select>
                      <select
                        aria-label="Karşılaştırma"
                        className={inputClass()}
                        value={f.operator}
                        onChange={(e) =>
                          update({ operator: e.target.value as LookupFilter['operator'], value: '' })
                        }
                      >
                        {Object.entries(operators).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <input
                        className={inputClass()}
                        disabled={['user', 'department', 'branch'].includes(f.operator)}
                        placeholder={
                          f.operator === 'selection'
                            ? 'Üst alanın anahtarı'
                            : ['user', 'department', 'branch'].includes(f.operator)
                              ? 'Oturumdan alınır'
                              : ''
                        }
                        aria-label="Filtre değeri"
                        value={f.value}
                        onChange={(e) => update({ value: e.target.value })}
                      />
                      <Button
                        aria-label="Filtreyi sil"
                        onClick={() => change({ filters: draft.filters.filter((_, j) => j !== i) })}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  )
                })}
                {draft.filters.some((f) => f.operator === 'selection') && (
                  <p className="text-xs text-(--fg-2)">
                    Önceki bir seçim alanının değişken adını girin. Önizlemede bu filtre uygulanmaz. Formda
                    üst alan seçilince sonuçlar süzülür.
                  </p>
                )}
                {draft.filters.some((f) => ['department', 'branch'].includes(f.operator)) && (
                  <p className="text-xs text-(--fg-2)">
                    Kullanıcı profilinde ilgili bilgi eksikse liste boş gelir.
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2 border-t border-(--border) pt-3">
                  <Button disabled={!ready} onClick={() => submit(false)}>
                    Önizle
                  </Button>
                  <Button
                    variant="primary"
                    disabled={!ready || !draft.name.trim()}
                    onClick={() => submit(true)}
                  >
                    Listeyi kaydet
                  </Button>
                </div>
              </div>
              {rows && (
                <div className={panel + ' overflow-auto'}>
                  <h3>Önizleme ({rows.length})</h3>
                  <table className="w-full text-left">
                    <thead>
                      <tr>
                        <th>{draft.valueColumn}</th>
                        <th>
                          {join ? join.table + '.' : ''}
                          {draft.labelColumn}
                        </th>
                        {draft.extra?.map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr className="border-t border-(--border)" key={row.value}>
                          <td className="py-2">{row.value}</td>
                          <td>{row.label}</td>
                          {draft.extra?.map((c) => (
                            <td key={c}>{row.extra?.[c]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </fieldset>
        )}
      </div>
    </>
  )
}
