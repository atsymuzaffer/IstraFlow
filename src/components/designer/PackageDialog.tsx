import { useState } from 'react'
import { api, refresh } from '../../domain/client'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'
import { PaperDialog } from '../requests/PrintRequest'
import type { Workflow } from '../../domain/types'

const labels = {
  role: 'Rol',
  lookup: 'SQL listesi',
  connection: 'SQL bağlantısı',
  endpoint: 'HTTP hedefi',
  process: 'Bağlı süreç',
}
type Need = { kind: keyof typeof labels; source: string; options: { id: string; name: string }[] }
type Preview = { name: string; nodes: number; needs: Need[]; file: unknown }

export function PackageDialog({
  workflow,
  choose,
  close,
  canExport,
}: {
  workflow: Workflow
  choose: (id: string) => void
  close: () => void
  canExport: boolean
}) {
  const [preview, set] = useState<Preview>()
  const [name, rename] = useState('')
  const [mapping, map] = useState<Record<string, string>>({})
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  async function run(action: () => Promise<void>) {
    wait(true)
    fail('')
    try {
      await action()
    } catch (e) {
      fail(e instanceof SyntaxError ? 'Geçerli bir JSON paketi seçin.' : (e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function download() {
    const data = await api('packages/' + encodeURIComponent(workflow.id))
    if (!data) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'istraflow-' + workflow.id + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function inspect(upload: File) {
    set(undefined)
    map({})
    if (upload.size > 200000) throw Error('En fazla 200 KB boyutunda bir paket seçin.')
    const file = JSON.parse(await upload.text())
    const result = await api('packages/preview', { file })
    if (!result) return
    set({ ...result, file })
    rename(result.name)
  }
  async function save() {
    if (!preview) return
    const result = await api('packages/import', { name, file: preview.file, mapping })
    if (result && (await refresh())) {
      choose(result.id)
      close()
    }
  }
  return (
    <PaperDialog
      title="Süreç paketi"
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="space-y-5 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Süreç paketi</h2>
          <Button disabled={busy} onClick={close}>
            Kapat
          </Button>
        </div>
        {canExport && (
          <section className="space-y-2 rounded-lg border border-(--border) p-4">
            <h3 className="text-sm font-semibold">{workflow.name}</h3>
            <p className="text-(--fg-2)">
              Paket formu, kuralları ve akışı içerir. Paylaşmadan önce metinleri ve SQL komutlarını kontrol
              edin. Talep kayıtları ve bağlantı parolaları aktarılmaz.
            </p>
            <Button disabled={busy} onClick={() => run(download)}>
              Paketi indir
            </Button>
          </section>
        )}
        <label className="grid gap-2 text-sm">
          Paket yükle
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            className={inputClass()}
            onChange={(e) => {
              const upload = e.target.files?.[0]
              e.target.value = ''
              if (upload) void run(() => inspect(upload))
            }}
          />
        </label>
        {preview && (
          <div className="space-y-3">
            <p className="text-sm">
              {preview.name} / {preview.nodes} düğüm
            </p>
            <label className="grid gap-1">
              Yeni süreç adı
              <input
                className={inputClass()}
                value={name}
                maxLength={80}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <h3 className="font-semibold">Yerel eşleştirmeler</h3>
            {preview.needs.length === 0 && <p>Bu süreç için eşleştirme gerekmiyor.</p>}
            {preview.needs.map(({ kind, source, options }) => {
              const key = kind + ':' + source
              return (
                <label key={key} className="grid items-center gap-2 sm:grid-cols-2">
                  <span className="break-words">
                    {labels[kind]} / {source}
                  </span>
                  <select
                    className={inputClass()}
                    value={mapping[key] ?? ''}
                    disabled={busy || !options.length}
                    onChange={(e) => map({ ...mapping, [key]: e.target.value })}
                  >
                    <option value="">
                      {!options.length
                        ? 'Yerel seçenek bulunamadı'
                        : options.some((o) => o.name === source)
                          ? 'Eşleştirme seçin'
                          : 'Aynı ad bulunamadı. Karşılığını seçin.'}
                    </option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
            <p className="text-(--fg-2)">
              Yeni bir taslak oluşturulur. Yayımlamadan önce erişim kurallarını ve işlem adımlarını inceleyin.
            </p>
            <Button
              variant="primary"
              disabled={busy || !name.trim() || preview.needs.some((n) => !mapping[n.kind + ':' + n.source])}
              onClick={() => run(save)}
            >
              Taslak olarak içe aktar
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-(--rejected)">
            {error}
          </p>
        )}
      </div>
    </PaperDialog>
  )
}
