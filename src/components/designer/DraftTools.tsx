import { useEffect, useState } from 'react'
import { ClipboardPaste, Copy, Undo2, Redo2, Network } from 'lucide-react'
import type { Workflow } from '../../domain/types'
import { sendCommand } from '../../domain/client'
import { useUiStore } from '../../state/uiStore'
import { Button } from '../ui/Button'

export function DraftTools({ workflow, reset }: { workflow: Workflow; reset: () => void }) {
  const selectedId = useUiStore((s) => s.selectedDesignerNodeId)
  const node = workflow.nodes.find((n) => n.id === selectedId && n.type !== 'start')
  const [copied, copy] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, notify] = useState('')
  const tools = [
    ['alignDraft', 'Otomatik hizala', Network, false],
    ['copyStep', 'Düğümü kopyala', Copy, !node],
    ['pasteStep', 'Düğümü yapıştır', ClipboardPaste, !workflow.nodes.some((n) => n.id === copied)],
    ['undoDraft', 'Akışta geri al', Undo2, false],
    ['redoDraft', 'Akışta yinele', Redo2, false],
  ] as const
  async function run(action: string) {
    if (busy) return
    if (document.querySelector('.workflow-node-inspector[data-dirty]')) {
      notify('Önce adım değişikliklerini uygulayın veya geri alın.')
      return
    }
    if (action === 'copyStep') {
      if (node) {
        copy(node.id)
        notify(node.label + ' kopyalandı.')
      }
      return
    }
    setBusy(true)
    try {
      await sendCommand({ action, workflowId: workflow.id, nodeId: copied })
      useUiStore.getState().setSelectedDesignerNodeId(null)
      reset()
      notify(
        action === 'alignDraft'
          ? 'Akış hizalandı.'
          : action === 'pasteStep'
            ? 'Adım kopyası eklendi. Çıkışları bağlayın.'
            : action === 'undoDraft'
              ? 'İşlem geri alındı.'
              : 'İşlem yinelendi.',
      )
    } catch (e) {
      notify((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => notify(''), 4000)
    return () => clearTimeout(t)
  }, [message])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable],.workflow-node-inspector')) ||
        window.getSelection()?.toString()
      )
        return
      const action = (
        {
          c: 'copyStep',
          v: 'pasteStep',
          z: e.shiftKey ? 'redoDraft' : 'undoDraft',
          y: 'redoDraft',
        } as Record<string, string>
      )[e.key.toLowerCase()]
      const button = action && document.querySelector<HTMLButtonElement>('[data-edit="' + action + '"]')
      if (button && !button.disabled) {
        e.preventDefault()
        button.click()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  return (
    <div role="group" aria-label="Taslak araçları" className="flex gap-1">
      {tools.map(([action, title, Icon, disabled]) => (
        <Button
          variant="ghost"
          key={action}
          className="w-8 px-0! [&_svg]:shrink-0"
          title={title}
          aria-label={title}
          data-edit={action}
          disabled={disabled || busy}
          onClick={() => run(action)}
        >
          <Icon size={16} />
        </Button>
      ))}
      {message && (
        <p
          role="status"
          className="pointer-events-none fixed bottom-20 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-lg border border-(--border) bg-(--surface) px-4 py-3 text-xs shadow-ctrl"
        >
          {message}
        </p>
      )}
    </div>
  )
}
