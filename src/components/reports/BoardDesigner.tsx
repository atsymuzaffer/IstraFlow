import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, GripVertical, Plus } from 'lucide-react'
import { api } from '../../domain/client'
import { metrics, newCard, visuals, type Board, type CardSpec, type ReportSource } from '../../domain/board'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import { ReportParameters } from './ReportParameters'
import { ReportCard } from './ReportCard'

function Editor({
  spec,
  sources,
  change,
  cancel,
  save,
  busy,
}: {
  spec: CardSpec
  sources: ReportSource[]
  change: (s: CardSpec) => void
  cancel: () => void
  save: () => void
  busy: boolean
}) {
  const [preview, show] = useState<CardSpec>()
  const source = sources.find((s) => s.id === spec.source)!
  function patch(values: Partial<CardSpec>) {
    change({ ...spec, ...values })
    show(undefined)
  }
  function column(label: string, key: 'group' | 'cross' | 'filter' | 'sort' | 'value', blank?: string) {
    return (
      <label>
        {label}
        <select
          className={inputClass()}
          value={spec[key] ?? ''}
          onChange={(e) => patch({ [key]: e.target.value, ...(key === 'filter' ? { phrase: '' } : {}) })}
        >
          {blank && <option value="">{blank}</option>}
          {source.columns.map((c) => (
            <option key={c.key} value={c.key}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const invalid =
    !spec.title.trim() ||
    spec.parameters?.some((p) => !p.label.trim()) ||
    (spec.kind === 'pivot' && (!spec.cross || spec.group === spec.cross)) ||
    (spec.kind === 'table' ? !spec.columns.length : spec.metric !== 'rows' && !spec.value)
  return (
    <fieldset
      disabled={busy}
      className="min-w-0 space-y-4 rounded-lg border border-(--accent) bg-(--bg-sidebar) p-4 text-xs"
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label>
          Rapor adı
          <input
            autoFocus
            maxLength={128}
            value={spec.title}
            onChange={(e) => patch({ title: e.target.value })}
            className={inputClass()}
          />
        </label>
        <label>
          Veri kaynağı
          <select
            className={inputClass()}
            value={spec.source}
            onChange={(e) => {
              const next = newCard(sources.find((s) => s.id === e.target.value)!, spec.id)
              patch({
                ...next,
                title: spec.title === source.title ? next.title : spec.title,
                wide: spec.wide,
              })
            }}
          >
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.limit ? 'SQL · ' : ''}
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Görünüm
          <select
            className={inputClass()}
            value={spec.kind}
            onChange={(e) =>
              patch({
                kind: e.target.value as CardSpec['kind'],
                cross: spec.cross || source.columns.find((c) => c.key !== spec.group)?.key,
              })
            }
          >
            {Object.entries(visuals).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-(--fg-2)">
        {source.limit
          ? 'Filtre ve hesaplar SQL listesinden dönen en fazla ' + source.limit + ' kayda uygulanır.'
          : 'Her kayıt bir süreç sürümünü temsil eder. SQL raporları için yetkili bir yönetici Veri kaynakları bölümünde bağımsız liste tanımlayabilir.'}
      </p>
      {source.limit && (
        <ReportParameters
          source={source}
          params={spec.parameters ?? []}
          change={(parameters) => patch({ parameters })}
        />
      )}
      {spec.kind === 'table' ? (
        <fieldset className="flex flex-wrap gap-3">
          <legend className="mb-2">Sütunlar seçtiğiniz sırayla gösterilir</legend>
          {source.columns.map((c) => {
            const place = spec.columns.indexOf(c.key)
            return (
              <label className="flex items-center gap-1" key={c.key}>
                <input
                  type="checkbox"
                  checked={place >= 0}
                  onChange={(e) =>
                    patch({
                      columns: e.target.checked
                        ? [...spec.columns, c.key]
                        : spec.columns.filter((k) => k !== c.key),
                    })
                  }
                />
                {place >= 0 && place + 1 + '. '}
                {c.title}
              </label>
            )
          })}
        </fieldset>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {spec.kind === 'pivot' && (
            <>
              {column('Satır ekseni', 'group')}
              {column('Sütun ekseni', 'cross')}
              {spec.group === spec.cross && <p role="alert">İki farklı eksen seçin.</p>}
            </>
          )}
          {spec.kind === 'bars' && column('Grupla', 'group')}
          <label>
            Hesaplama
            <select
              className={inputClass()}
              value={spec.metric}
              onChange={(e) => patch({ metric: e.target.value as CardSpec['metric'] })}
            >
              {Object.entries(metrics).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {spec.metric !== 'rows' && column('Sayısal sütun', 'value', 'Sütun seçin')}
        </div>
      )}
      <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {column('Filtre sütunu', 'filter', 'Filtre yok')}
        <label>
          İçeren
          <input
            className={inputClass()}
            disabled={!spec.filter}
            maxLength={128}
            value={spec.phrase}
            onChange={(e) => patch({ phrase: e.target.value })}
          />
        </label>
        {column('Kaynak sıralaması', 'sort', 'Varsayılan')}
        <label>
          Sıralama yönü
          <select
            className={inputClass()}
            disabled={!spec.sort}
            value={Number(spec.descending)}
            onChange={(e) => patch({ descending: e.target.value === '1' })}
          >
            <option value="0">Artan</option>
            <option value="1">Azalan</option>
          </select>
        </label>
      </div>
      {preview && <ReportCard spec={preview} canExport={false} />}
      <div className="flex flex-wrap items-center gap-2">
        <label className="mr-auto flex gap-2">
          <input type="checkbox" checked={spec.wide} onChange={(e) => patch({ wide: e.target.checked })} />
          Tam genişlik
        </label>
        <Button variant="ghost" onClick={cancel}>
          Vazgeç
        </Button>
        <Button disabled={invalid} onClick={() => show({ ...spec })}>
          Önizle
        </Button>
        <Button variant="primary" disabled={invalid} onClick={save}>
          Panoya kaydet
        </Button>
      </div>
    </fieldset>
  )
}

export function BoardDesigner({ canExport }: { canExport: boolean }) {
  const [data, set] = useState<Board>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [draft, edit] = useState<CardSpec>()
  const [drag, hold] = useState('')
  useEffect(() => {
    let alive = true
    api('board')
      .then((board) => {
        if (alive) set(board)
      })
      .catch((e) => {
        if (alive) fail(e.message)
      })
    return () => {
      alive = false
    }
  }, [])
  const cards = data?.cards ?? []
  async function persist(next: CardSpec[]) {
    if (!data || busy) return
    wait(true)
    fail('')
    try {
      const { version } = await api('board', { version: data.version, cards: next })
      set({ ...data, version, cards: next })
      edit(undefined)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= cards.length || from === to || draft) return
    const next = [...cards]
    next.splice(to, 0, ...next.splice(from, 1))
    void persist(next)
  }
  const locked = busy || !!draft
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Kişisel panom</h2>
          <p className="mt-1 text-xs text-(--fg-2)">
            Kartları tutamaçtan sürükleyin veya oklarla sıralayın. Düzeniniz hesabınıza kaydedilir.
          </p>
        </div>
        <Button
          variant="primary"
          disabled={!data || locked || cards.length >= 12}
          onClick={() => {
            if (data) edit(newCard(data.sources[0], crypto.getRandomValues(new Uint32Array(4)).join('-')))
          }}
        >
          <Plus size={15} />
          Yeni rapor
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-(--rejected)">
          {error}
        </p>
      )}
      {!data && !error && <p>Pano yükleniyor…</p>}
      {data && draft && (
        <Editor
          spec={draft}
          sources={data.sources}
          busy={busy}
          change={edit}
          cancel={() => {
            fail('')
            edit(undefined)
          }}
          save={() =>
            persist(
              cards.some((c) => c.id === draft.id)
                ? cards.map((c) => (c.id === draft.id ? draft : c))
                : [...cards, draft],
            )
          }
        />
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {cards.map((s, i) => (
          <article
            key={s.id}
            aria-label={s.title}
            onDragOver={(e) => {
              if (drag) e.preventDefault()
            }}
            onDrop={(e) => {
              e.preventDefault()
              move(
                cards.findIndex((c) => c.id === drag),
                i,
              )
              hold('')
            }}
            className={
              'flex min-w-0 flex-col rounded-lg border bg-(--bg-sidebar) p-4 text-xs ' +
              (s.wide ? 'lg:col-span-2 ' : '') +
              (drag === s.id ? 'border-(--accent) opacity-60' : 'border-(--border)')
            }
          >
            <div className="mb-4 flex flex-wrap items-center gap-1">
              <span
                draggable={!locked}
                className="cursor-grab p-1 text-(--fg-2)"
                title="Kartı taşı"
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', s.id)
                  hold(s.id)
                }}
                onDragEnd={() => hold('')}
              >
                <GripVertical size={16} />
              </span>
              <h3 className="mr-auto truncate text-sm font-semibold">{s.title}</h3>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Öne al"
                disabled={locked || !i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowLeft size={14} />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Arkaya al"
                disabled={locked || i === cards.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowRight size={14} />
              </Button>
              <Button
                size="sm"
                disabled={locked}
                onClick={(e) => {
                  edit(s)
                  e.currentTarget.closest('section')?.scrollIntoView({ block: 'start' })
                }}
              >
                Düzenle
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={locked}
                onClick={() => {
                  if (window.confirm('“' + s.title + '” panodan kaldırılsın mı?'))
                    void persist(cards.filter((c) => c !== s))
                }}
              >
                Kaldır
              </Button>
            </div>
            <ReportCard key={JSON.stringify(s)} spec={s} canExport={canExport} />
          </article>
        ))}
      </div>
    </section>
  )
}
