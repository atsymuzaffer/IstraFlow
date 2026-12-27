import { useState } from 'react'
import { sendCommand } from '../../domain/client'
import { reusableSteps } from '../../domain/subprocess'
import type { Workflow } from '../../domain/types'
import { useDomainState } from '../../state/useDomainState'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

export function SubprocessPicker({
  workflow,
  edge,
  close,
}: {
  workflow: Workflow
  edge: string
  close: () => void
}) {
  const { workflows } = useDomainState()
  const [expanded, toggle] = useState(false)
  const [id, select] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  if (!expanded) return <Button onClick={() => toggle(true)}>Alt süreç ekle</Button>
  const choices = workflows
    .map((source) => ({ source, steps: reusableSteps(source, workflow) }))
    .filter((c) => c.steps.length)
  const selected = choices.find((c) => c.source.id === id) ?? choices[0]
  if (!selected)
    return (
      <p className="text-xs text-(--fg-2)">
        Sıralı onay, bekleme veya bildirim içeren başka bir süreç yayımlayın.
      </p>
    )
  async function insert() {
    wait(true)
    try {
      await sendCommand({
        action: 'insertSubprocess',
        workflowId: workflow.id,
        edgeId: edge,
        sourceId: selected.source.id,
      })
      close()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="grid gap-2 border-t border-(--border) pt-3 text-xs text-(--fg-2)">
      <label className="grid gap-1">
        Yayımlanmış alt süreç
        <select
          aria-label="Alt süreç"
          className={inputClass()}
          value={selected.source.id}
          disabled={busy}
          onChange={(e) => {
            select(e.target.value)
            fail('')
          }}
        >
          {choices.map(({ source }) => (
            <option key={source.id} value={source.id}>
              {source.name} · v{source.version ?? 1}
            </option>
          ))}
        </select>
      </label>
      <ol className="max-h-24 list-inside list-decimal overflow-auto break-words text-(--fg-1)">
        {selected.steps.map((step) => (
          <li key={step.id}>{step.label}</li>
        ))}
      </ol>
      <p>
        Bu sürümün adımları kopyalanır. Mevcut form kullanılır. Alan düzenleme izinlerini yeniden
        belirleyin.
      </p>
      {error && (
        <p role="alert" className="text-(--rejected)">
          {error}
        </p>
      )}
      <Button variant="primary" disabled={busy} onClick={insert}>
        Adımları ekle
      </Button>
    </div>
  )
}
