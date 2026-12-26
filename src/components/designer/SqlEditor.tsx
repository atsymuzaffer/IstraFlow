import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Code, Database, TableProperties } from 'lucide-react'
import { api } from '../../domain/client'
import { formFieldsOf } from '../../domain/engine'
import type { DataConnection, Column } from '../../domain/lookup'
import type { Workflow } from '../../domain/types'
import { parseMutation, renderMutation, type Mutation, type WriteMapping } from '../../domain/mutation'
import { inputClass, textareaClass } from '../ui/controls'
import { Button } from '../ui/Button'

type Draft = Mutation & { type: 'sql'; label: string }
const panel = 'min-w-0 space-y-3 rounded-lg border border-(--border) bg-(--bg) p-4'
const label = 'grid gap-1 text-xs text-(--fg-2)'
const blank: WriteMapping = { operation: 'INSERT', table: '', bindings: [], where: [] }
const targets = { INSERT: 'Kayıt ekle', UPDATE: 'Kayıt güncelle', DELETE: 'Kayıt sil' } as const
function read(text: string) {
  try {
    return parseMutation(text)
  } catch {
    return undefined
  }
}

export function SqlEditor({
  draft,
  update,
  workflow,
}: {
  draft: Draft
  update: (d: Draft) => void
  workflow: Workflow
}) {
  const [sources, setSources] = useState<DataConnection[]>()
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  const [checking, wait] = useState(false)
  const [manual, setManual] = useState(!!draft.statement && !read(draft.statement))
  const [mapping, map] = useState(() => read(draft.statement) ?? blank)
  const [columns, show] = useState<{ connection: string; table: string; schema: Column[] }>()
  const editor = useRef<HTMLTextAreaElement>(null)
  const source = sources?.find((s) => s.id === draft.connection)
  const query = read(draft.statement)
  const target = manual ? query?.table : mapping.table
  const validTable = source?.writable.includes(target ?? '')
  const schema =
    columns && columns.connection === draft.connection && columns.table === target ? columns.schema : []
  const fields = formFieldsOf(workflow)
  const grids = fields.filter((f) => f.type === 'grid')
  const each = grids.find((f) => f.key === draft.each)
  const variables = [
    { key: '_requestId', label: 'Başvuru numarası' },
    { key: '_ownerId', label: 'Başvuranın kimliği' },
    ...(each
      ? [
          { key: '_rowNumber', label: 'Satır numarası' },
          ...(each.grid ?? []).map((c) => ({ key: '_row_' + c.key, label: 'Satır / ' + c.label })),
        ]
      : []),
    ...fields,
  ]
  useEffect(() => {
    let active = true
    api('studio/sources')
      .then((data) => {
        if (active) setSources(data.connections.filter((s: DataConnection) => s.writable.length))
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!target || !validTable) return
    let active = true
    const connection = draft.connection
    api('studio/columns?' + new URLSearchParams({ connection, table: target }))
      .then((schema) => {
        if (active) show({ connection, table: target, schema })
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [draft.connection, target, validTable])
  function change(patch: Partial<Mutation>) {
    notify('')
    fail('')
    update({ ...draft, ...patch })
  }
  function apply(next: WriteMapping) {
    map(next)
    try {
      change({ statement: renderMutation(next) })
    } catch (e) {
      change({ statement: '' })
      if (next.table) fail((e as Error).message)
    }
  }
  function setBinding(kind: 'bindings' | 'where', column: string, key: string) {
    const items = mapping[kind].filter((b) => b.column !== column)
    if (key) items.push({ column, key })
    apply({ ...mapping, [kind]: items })
  }
  function insert(key: string) {
    const area = editor.current
    if (!area) return
    const start = area.selectionStart
    change({
      statement: draft.statement.slice(0, start) + '@' + key + draft.statement.slice(area.selectionEnd),
    })
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + key.length + 1, start + key.length + 1)
    })
  }
  async function inspect() {
    fail('')
    notify('')
    wait(true)
    try {
      const result = await api('studio/validate-write', {
        workflowId: workflow.id,
        connection: draft.connection,
        statement: draft.statement,
        each: draft.each,
      })
      notify(
        result.operation +
          ' / ' +
          result.table +
          ' / ' +
          result.parameters.length +
          ' değişken doğrulandı. Kayıt yazılmadı.',
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const unknown =
    query && [...query.bindings, ...query.where].find((b) => !variables.some((f) => f.key === b.key))
  const missing =
    query &&
    schema.length > 0 &&
    [...query.bindings, ...query.where].find((b) => !schema.some((c) => c.name === b.column))
  const duplicate =
    query &&
    (['bindings', 'where'] as const).some(
      (k) => new Set(query[k].map((b) => b.column)).size !== query[k].length,
    )
  const problem =
    error ||
    (unknown
      ? 'Formda bulunmayan değişken @' + unknown.key
      : missing
        ? 'Bulunamayan sütun — ' + missing.column
        : query && source && !validTable
          ? 'İzinli bir tablo seçin.'
          : '')
  return (
    <fieldset disabled={checking} className="grid min-w-0 items-start gap-4 lg:grid-cols-[280px_1fr]">
      <div className={panel}>
        <h3 className="flex items-center gap-2 font-medium">
          <Database size={16} />
          Hedef sistem
        </h3>
        <label className={label}>
          Yazma bağlantısı
          <select
            className={inputClass()}
            value={draft.connection}
            onChange={(e) => {
              const next = sources?.find((s) => s.id === e.target.value)
              map({ ...blank, table: next?.writable[0] ?? '' })
              change({ connection: e.target.value, statement: '' })
            }}
          >
            <option value="">Bağlantı seçin</option>
            {sources?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} / {s.driver}
              </option>
            ))}
          </select>
        </label>
        {sources?.length === 0 && (
          <p className="text-xs text-(--pending)">
            Yazmaya açık tablo yok. Sunucuda bağlantının yazma izinlerini tanımlayın.
          </p>
        )}
        {source && !manual && (
          <>
            <label className={label}>
              Hedef tablo
              <select
                className={inputClass()}
                value={mapping.table}
                onChange={(e) => apply({ ...blank, table: e.target.value })}
              >
                {!validTable && <option value="">Tablo seçin</option>}
                {source.writable.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className={label}>
              İşlem
              <select
                className={inputClass()}
                value={mapping.operation}
                onChange={(e) =>
                  apply({
                    ...blank,
                    table: mapping.table,
                    operation: e.target.value as WriteMapping['operation'],
                  })
                }
              >
                {Object.entries(targets).map(([op, v]) => (
                  <option key={op} value={op}>
                    {v} / {op}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {manual && source && (
          <p className="text-xs text-(--fg-2)">İzinli tablolar — {source.writable.join(', ')}</p>
        )}
        {!!grids.length && (
          <label className={label}>
            Çalışma biçimi
            <select
              className={inputClass()}
              value={draft.each ?? ''}
              onChange={(e) => change({ each: e.target.value || undefined })}
            >
              <option value="">Form için bir kez</option>
              {grids.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label} / Her satır için
                </option>
              ))}
            </select>
          </label>
        )}
        {each && (
          <p className="text-xs text-(--fg-2)">
            Tüm satırlar birlikte kaydedilir. Güncelleme veya silmede satır anahtarı ile başvuru ya da
            başvuran kimliğini birlikte kullanın.
          </p>
        )}
        <h3 className="border-t border-(--border) pt-3 font-medium">Son form değerleri</h3>
        {variables.map((v) => (
          <button
            type="button"
            key={v.key}
            disabled={!manual}
            onClick={() => insert(v.key)}
            className="flex w-full flex-wrap justify-between gap-1 text-left text-xs enabled:hover:underline"
          >
            <span>{v.label}</span>
            <span className="text-(--fg-2) wrap-anywhere">@{v.key}</span>
          </button>
        ))}
      </div>
      <div className={panel}>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={manual ? 'secondary' : 'primary'}
            disabled={manual && !!draft.statement && (!query || duplicate)}
            onClick={() => {
              if (manual) {
                map(query ?? { ...blank, table: source?.writable[0] ?? '' })
                setManual(false)
              }
            }}
          >
            <TableProperties size={14} />
            Sütun eşleme
          </Button>
          <Button variant={manual ? 'primary' : 'secondary'} onClick={() => setManual(true)}>
            <Code size={14} />
            SQL düzenle
          </Button>
        </div>
        {!manual && !source && (
          <p className="text-xs text-(--fg-2)">Eşlemeye başlamak için yazma bağlantısı seçin.</p>
        )}
        {!manual && validTable && (
          <>
            <p className="text-xs text-(--fg-2)">
              Her hedef sütun için bir değişken seçin. Boş bırakılan sütunlar komuta eklenmez.
            </p>
            {(['bindings', 'where'] as const).map((kind) => {
              if (kind === 'bindings' ? mapping.operation === 'DELETE' : mapping.operation === 'INSERT')
                return null
              return (
                <section key={kind} className="space-y-2">
                  <h4 className="font-semibold">
                    {kind === 'bindings' ? 'Yazılacak değerler' : 'Hedef kayıt koşulları (VE)'}
                  </h4>
                  {schema.map((c) => (
                    <label
                      key={c.name}
                      className="grid items-center gap-2 border-t border-(--border) pt-2 sm:grid-cols-[1fr_auto_1fr]"
                    >
                      <span className="wrap-anywhere">
                        {c.name} <small className="text-(--fg-2)">{c.type}</small>
                      </span>
                      <ArrowRight className="max-sm:hidden" size={14} />
                      <select
                        aria-label={(kind === 'bindings' ? 'Değer ' : 'Koşul ') + c.name}
                        className={inputClass()}
                        value={mapping[kind].find((b) => b.column === c.name)?.key ?? ''}
                        onChange={(e) => setBinding(kind, c.name, e.target.value)}
                      >
                        <option value="">Kullanma</option>
                        {variables.map((v) => (
                          <option key={v.key} value={v.key}>
                            {v.label} / @{v.key}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </section>
              )
            })}
          </>
        )}
        <label className={label}>
          {manual ? 'SQL komutu' : 'Oluşturulan SQL'}
          <textarea
            ref={editor}
            readOnly={!manual}
            className={textareaClass() + ' min-h-32'}
            maxLength={4000}
            placeholder="INSERT INTO [Tickets] ([Id], [Title]) VALUES (@_requestId, @subject)"
            value={draft.statement}
            onChange={(e) => change({ statement: e.target.value })}
          />
        </label>
        {manual && (
          <p className="text-xs text-(--fg-2)">
            İmlecin olduğu yere eklemek için değişkene tıklayın. Tek bir INSERT, UPDATE veya DELETE komutu
            kullanın. Koşulları AND ile birleştirin.
          </p>
        )}
        {query?.operation === 'DELETE' && (
          <p className="text-xs text-(--rejected)">Bu adım çalıştığında eşleşen kayıt silinir.</p>
        )}
        {query &&
          query.operation !== 'INSERT' &&
          !query.where.some((b) => b.key === '_requestId' || b.key === '_ownerId') && (
            <p className="text-xs text-(--pending)">
              Hedef yalnızca form değerleriyle seçiliyor. Kayıt kapsamını başvuru veya başvuran kimliğiyle
              sınırlayın.
            </p>
          )}
        <p className="text-xs text-(--fg-2)">
          Tam bir satır etkilenmezse işlem geri alınır. Kontrol sırasında veri yazılmaz.
        </p>
        <Button disabled={!draft.connection || !draft.statement} onClick={inspect}>
          <Check size={14} />
          {checking ? 'Kontrol ediliyor…' : 'Yazmadan kontrol et'}
        </Button>
        {problem && (
          <p role="alert" className="text-xs text-(--rejected)">
            {problem}
          </p>
        )}
        {notice && (
          <p role="status" className="text-xs text-(--approved)">
            {notice}
          </p>
        )}
      </div>
    </fieldset>
  )
}
