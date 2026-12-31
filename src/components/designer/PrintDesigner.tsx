import { useState, type DragEvent } from 'react'
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react'
import { sendCommand } from '../../domain/client'
import { formFieldsOf } from '../../domain/engine'
import { defaultLayout, type PrintBlock } from '../../domain/print'
import type { Workflow } from '../../domain/types'
import { Sheet, PaperDialog } from '../requests/PrintRequest'
import { Button } from '../ui/Button'
import { inputClass, textareaClass } from '../ui/controls'

const labels = { meta: 'Talep bilgileri', heading: 'Başlık', text: 'Metin', line: 'Ayırıcı', field: 'Alan' }
export function PrintDesigner({ workflow, close }: { workflow: Workflow; close: () => void }) {
  const fields = formFieldsOf(workflow)
  const [layout, set] = useState(() => workflow.printLayout ?? defaultLayout(workflow.name, fields))
  const [preview, show] = useState(false)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [drag, hold] = useState<number | PrintBlock | null>(null)
  const { blocks } = layout
  const palette: PrintBlock[] = [
    ...(['meta', 'heading', 'text', 'line'] as const).map((kind) => ({
      kind,
      value: kind === 'heading' || kind === 'text' ? labels[kind] : '',
      half: false,
    })),
    ...fields.map((f) => ({ kind: 'field' as const, value: f.key, half: false })),
  ]
  function label(b: PrintBlock) {
    return b.kind === 'field'
      ? (fields.find((f) => f.key === b.value)?.label ?? 'Silinen alan · ' + b.value)
      : labels[b.kind]
  }
  function replace(next: PrintBlock[]) {
    set({ ...layout, blocks: next })
    fail('')
  }
  function insert(block: number | PrintBlock, at: number) {
    const next = [...blocks]
    if (typeof block !== 'number' && blocks.length >= 60) {
      fail('Belgede en fazla 60 öğe olabilir.')
      return
    }
    const item = typeof block === 'number' ? next.splice(block, 1)[0] : block
    next.splice(at, 0, item)
    replace(next)
  }
  function draggable(item: number | PrintBlock) {
    return {
      draggable: true,
      onDragStart: (e: DragEvent) => {
        e.dataTransfer.setData('text/plain', 'IstraFlow')
        hold(item)
      },
      onDragEnd: () => {
        hold(null)
      },
    }
  }
  function target(at: number) {
    return {
      onDragOver: (e: DragEvent) => {
        if (drag !== null) e.preventDefault()
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (drag !== null) insert(drag, at)
        hold(null)
      },
    }
  }
  async function save() {
    wait(true)
    try {
      await sendCommand({ action: 'printLayout', workflowId: workflow.id, layout })
      close()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <PaperDialog title="Belge tasarımı" close={close}>
      <fieldset disabled={busy}>
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-(--border) bg-(--bg-sidebar) p-3">
          <h2 className="mr-auto text-sm font-semibold">Belge tasarımı · A4</h2>
          <Button onClick={() => show(!preview)}>{preview ? 'Düzenle' : 'Önizle'}</Button>
          <Button variant="ghost" onClick={close}>
            Vazgeç
          </Button>
          <Button variant="primary" disabled={!blocks.length || !layout.title.trim()} onClick={save}>
            Belgeyi kaydet
          </Button>
          {error && (
            <p role="alert" className="basis-full text-(--rejected)">
              {error}
            </p>
          )}
        </div>
        {preview ? (
          <div className="p-4">
            <Sheet layout={layout} fields={fields} />
          </div>
        ) : (
          <div className="grid gap-4 p-4 sm:grid-cols-[200px_minmax(0,1fr)]">
            <aside className="space-y-2 sm:sticky sm:top-16 sm:max-h-[70dvh] sm:overflow-auto">
              <h3 className="font-semibold">Belge öğeleri</h3>
              <p className="leading-5 text-(--fg-2)">
                Öğeyi sayfaya sürükleyin veya sonuna eklemek için seçin.
              </p>
              <div className="flex flex-wrap gap-1 sm:flex-col">
                {palette.map((b, i) => (
                  <Button
                    size="sm"
                    className="justify-start cursor-grab"
                    key={i}
                    {...draggable(b)}
                    onClick={() => insert(b, blocks.length)}
                  >
                    <GripVertical size={13} />
                    <span className="truncate">{label(b)}</span>
                  </Button>
                ))}
              </div>
            </aside>
            <div className="min-w-0 space-y-3">
              <label>
                Belge başlığı
                <input
                  className={inputClass()}
                  maxLength={100}
                  value={layout.title}
                  onChange={(e) => set({ ...layout, title: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-2" {...target(blocks.length)}>
                {blocks.map((b, i) => {
                  const patch = (data: Partial<PrintBlock>) =>
                    replace(blocks.map((item, j) => (i === j ? { ...item, ...data } : item)))
                  return (
                    <div
                      key={i}
                      {...target(i)}
                      className={
                        'min-w-0 rounded-lg border border-(--border) bg-(--bg-sidebar) p-2 ' +
                        (b.half ? '' : 'col-span-2')
                      }
                    >
                      <div className="flex items-center gap-1 flex-wrap">
                        <span {...draggable(i)} className="cursor-grab p-1 text-(--fg-2)" title="Öğeyi taşı">
                          <GripVertical size={15} />
                        </span>
                        <span className="mr-auto truncate">{label(b)}</span>
                        <label className="flex gap-1 items-center">
                          <input
                            type="checkbox"
                            checked={b.half}
                            onChange={(e) => patch({ half: e.target.checked })}
                          />
                          Yarım
                        </label>
                        <Button
                          aria-label="Yukarı taşı"
                          variant="ghost"
                          size="sm"
                          disabled={!i}
                          onClick={() => insert(i, i - 1)}
                        >
                          <ArrowUp size={14} />
                        </Button>
                        <Button
                          aria-label="Aşağı taşı"
                          variant="ghost"
                          size="sm"
                          disabled={i === blocks.length - 1}
                          onClick={() => insert(i, i + 1)}
                        >
                          <ArrowDown size={14} />
                        </Button>
                        <Button
                          aria-label="Öğeyi kaldır"
                          variant="ghost"
                          size="sm"
                          onClick={() => replace(blocks.filter((_, j) => i !== j))}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                      {(b.kind === 'text' || b.kind === 'heading') && (
                        <textarea
                          className={textareaClass()}
                          aria-label={label(b)}
                          rows={b.kind === 'text' ? 3 : 1}
                          value={b.value}
                          onChange={(e) => patch({ value: e.target.value })}
                          maxLength={600}
                        />
                      )}
                    </div>
                  )
                })}
                <div className="col-span-2 rounded-lg border border-dashed border-(--border) py-5 text-center text-(--fg-2)">
                  Buraya bırakın · {blocks.length} / 60
                </div>
              </div>
            </div>
          </div>
        )}
      </fieldset>
    </PaperDialog>
  )
}
