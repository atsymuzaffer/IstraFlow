import { useState, useRef, useEffect } from 'react'
import { FileUp, Eye, Download } from 'lucide-react'
import { api } from '../../domain/client'
import { Button } from '../ui/Button'
import type { PDFDocumentProxy } from 'pdfjs-dist'

interface Info {
  name: string
  type: string
}
function Pdf({ source }: { source: string | File }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [doc, set] = useState<PDFDocumentProxy>()
  const [page, go] = useState(1)
  const [error, fail] = useState('')
  useEffect(() => {
    let active = true
    let destroy: (() => void) | undefined
    async function load() {
      const [pdf, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ])
      if (!active) return
      pdf.GlobalWorkerOptions.workerSrc = worker.default
      const data =
        source instanceof File
          ? await source.arrayBuffer()
          : await fetch(source).then((r) => {
              if (!r.ok) throw Error()
              return r.arrayBuffer()
            })
      if (!active) return
      const job = pdf.getDocument({ data, useWasm: false, maxImageSize: 16000000 })
      destroy = () => void job.destroy()
      const result = await job.promise
      if (active) set(result)
    }
    load().catch(() => {
      if (active) fail('PDF önizlenemedi. Dosyanın şifresiz ve geçerli olduğunu kontrol edin.')
    })
    return () => {
      active = false
      destroy?.()
    }
  }, [source])
  useEffect(() => {
    if (!doc) return
    let active = true
    let cancel: (() => void) | undefined
    doc
      .getPage(page)
      .then((p) => {
        if (!active || !canvas.current) return
        const base = p.getViewport({ scale: 1 })
        const viewport = p.getViewport({ scale: Math.min(1120 / base.width, 1600 / base.height) })
        const target = canvas.current
        target.width = viewport.width
        target.height = viewport.height
        const job = p.render({ canvas: target, viewport })
        cancel = () => job.cancel()
        return job.promise
      })
      .catch(() => {
        if (active) fail('Bu sayfa gösterilemiyor.')
      })
    return () => {
      active = false
      cancel?.()
    }
  }, [doc, page])
  if (error) return <p role="alert">{error}</p>
  return (
    <div className="space-y-2">
      {doc ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={page === 1} onClick={() => go(page - 1)}>
            Önceki sayfa
          </Button>
          <span>
            {page} / {doc.numPages}
          </span>
          <Button size="sm" disabled={page >= doc.numPages} onClick={() => go(page + 1)}>
            Sonraki sayfa
          </Button>
        </div>
      ) : (
        <p role="status">PDF yükleniyor…</p>
      )}
      <canvas ref={canvas} aria-label="PDF sayfası" className="w-full rounded-md" />
    </div>
  )
}
function ImagePreview({ source }: { source: string | File }) {
  const [url, set] = useState('')
  const [error, fail] = useState(false)
  useEffect(() => {
    let alive = true
    const reader = new FileReader()
    reader.onload = () => {
      if (alive) set(String(reader.result))
    }
    const file =
      source instanceof File
        ? Promise.resolve(source)
        : fetch(source).then((r) => {
            if (!r.ok) throw Error()
            return r.blob()
          })
    file
      .then((b) => {
        if (alive) reader.readAsDataURL(b)
      })
      .catch(() => {
        if (alive) fail(true)
      })
    return () => {
      alive = false
      reader.abort()
    }
  }, [source])
  if (error) return <p role="alert">Görsel yüklenemedi.</p>
  return url ? (
    <img
      src={url}
      alt="Eklenen görsel"
      className="max-h-96 max-w-full rounded-lg"
      onError={() => fail(true)}
    />
  ) : (
    <p>Görsel yükleniyor…</p>
  )
}
function Attachment({ value, file }: { value: string; file?: File }) {
  const [info, set] = useState<Info | undefined>(file)
  const [visible, show] = useState(false)
  const [error, fail] = useState(false)
  const route = 'form-files/' + encodeURIComponent(value)
  const source = file ?? '/api/' + route
  useEffect(() => {
    if (file) return
    let active = true
    api(route + '?info=1')
      .then((v) => {
        if (active) set(v)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [route, file])
  if (error) return <p role="alert">Dosyaya erişilemiyor.</p>
  if (!info) return <p>Dosya yükleniyor…</p>
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-all">{info.name}</span>
        <Button size="sm" aria-expanded={visible} onClick={() => show(!visible)}>
          <Eye size={14} />
          {visible ? 'Önizlemeyi kapat' : 'Dosyayı önizle'}
        </Button>
        {!file && (
          <a href={'/api/' + route} download className="inline-flex items-center gap-1 underline">
            <Download size={14} />
            İndir
          </a>
        )}
      </div>
      {visible &&
        (info.type === 'application/pdf' ? <Pdf source={source} /> : <ImagePreview source={source} />)}
    </div>
  )
}
export function FileField({
  value,
  id,
  onChange,
  upload = false,
}: {
  value: string
  id?: string
  onChange?: (s: string) => void
  upload?: boolean
}) {
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [local, keep] = useState<File>()
  const input = useRef<HTMLInputElement>(null)
  const update = useRef(onChange)
  useEffect(() => {
    update.current = onChange
  }, [onChange])
  async function add(file: File) {
    fail('')
    if (file.size > 1048576 || !file.size || !/\.(pdf|png|jpe?g)$/i.test(file.name)) {
      fail('1 MB veya daha küçük bir PDF, PNG ya da JPEG seçin.')
      return
    }
    wait(true)
    try {
      if (!upload) {
        keep(file)
        update.current?.('00000000-0000-4000-8000-000000000000')
        return
      }
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = () => reject(Error('Dosya okunamadı.'))
        reader.readAsDataURL(file)
      })
      const saved = await api('form-files', { name: file.name, content })
      if (input.current) update.current?.(saved.id)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div data-uploading={busy || undefined} className="space-y-2 text-xs">
      {onChange && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={id}
            hidden
            ref={input}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void add(f)
            }}
          />
          <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <FileUp size={14} />
            {busy ? 'Yükleniyor…' : value ? 'Dosyayı değiştir' : 'Dosya seç'}
          </Button>
          {value && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                keep(undefined)
                onChange('')
                fail('')
              }}
            >
              Dosyayı kaldır
            </Button>
          )}
          <span className="text-(--fg-2)">
            PDF, PNG veya JPEG / 1 MB{!upload ? ' / Önizlemede saklanmaz' : ''}
          </span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-(--rejected)">
          {error}
        </p>
      )}
      {value ? (
        <Attachment key={value + (local?.name ?? '')} value={value} file={local} />
      ) : (
        !onChange && 'Dosya yok'
      )}
    </div>
  )
}
