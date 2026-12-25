import { useState } from 'react'
import { sendCommand } from '../../domain/client'
import type { Workflow } from '../../domain/types'
import { useUiStore } from '../../state/uiStore'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

const labels = { draft: 'Taslak', active: 'Yayında', archived: 'Arşiv' }

export function WorkflowToolbar({ workflow, workflows, select }: {
  workflow: Workflow
  workflows: Workflow[]
  select: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [copy, setCopy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function choose(id: string) {
    useUiStore.getState().setSelectedDesignerNodeId(null)
    select(id)
  }

  async function change(action: 'copy' | 'version' | 'publish' | 'archive') {
    if (action === 'archive' && !window.confirm('Bu sürüm arşivlensin mi? Mevcut talepler etkilenmez.')) return
    setBusy(true)
    setError('')
    try {
      const result = await sendCommand<Workflow>({
        action, workflowId: workflow.id, name: action === 'copy' ? name : undefined,
      })
      choose(result.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Akış güncellenemedi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-(--border) px-4 py-2">
      <h1 className="sr-only">Akış tasarımı</h1>
      <select className={inputClass() + ' min-w-0 max-w-sm'} aria-label="Akış ve sürüm"
        value={workflow.id} disabled={busy} onChange={e => choose(e.target.value)}>
        {workflows.map(w => (
          <option key={w.id} value={w.id}>
            {w.name} / v{w.version ?? 1} / {labels[w.lifecycle ?? 'active']}
          </option>
        ))}
      </select>
      {copy ? (
        <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); change('copy') }}>
          <input aria-label="Yeni akış adı" placeholder="Yeni akış adı" maxLength={80} required
            value={name} onChange={e => setName(e.target.value)} className={inputClass() + ' max-w-48'} />
          <Button type="submit" variant="primary" disabled={busy}>Taslak oluştur</Button>
          <Button variant="ghost" onClick={() => setCopy(false)}>Vazgeç</Button>
        </form>
      ) : (
        <>
          {workflow.lifecycle === 'draft' ? (
            <Button variant="primary" disabled={busy} onClick={() => change('publish')}>Yayımla</Button>
          ) : (
            <Button variant="primary" disabled={busy} onClick={() => change('version')}>Yeni sürüm</Button>
          )}
          <Button disabled={busy} onClick={() => setCopy(true)}>Kopyala</Button>
          {workflow.lifecycle !== 'archived' && (
            <Button variant="ghost" disabled={busy} onClick={() => change('archive')}>Arşivle</Button>
          )}
        </>
      )}
      {error && <p role="alert" className="basis-full text-xs text-(--rejected)">{error}</p>}
    </header>
  )
}
