import { t } from '../../lib/i18n'
import { useState } from 'react'
import { sendCommand } from '../../domain/client'
import type { Workflow } from '../../domain/types'
import { useUiStore } from '../../state/uiStore'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

const labels = { draft: t('Taslak'), active: t('Yayında'), archived: t('Arşiv') }

export function WorkflowToolbar({ workflow, workflows, select }: {
  workflow: Workflow
  workflows: Workflow[]
  select: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [copy, setCopy] = useState<false|'copy'|'createProcess'>(false)
  const [template, setTemplate] = useState('general')
  const [description, describe] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function choose(id: string) {
    useUiStore.getState().setSelectedDesignerNodeId(null)
    select(id)
  }

  async function change(action: 'createProcess' | 'copy' | 'version' | 'publish' | 'archive') {
    if (action === 'archive' && !window.confirm(t('Bu sürüm arşivlensin mi? Mevcut talepler etkilenmez.'))) return
    setBusy(true)
    setError('')
    try {
      const result = await sendCommand<Workflow>({
        action, workflowId: workflow.id, template, description, name: action === 'copy' || action === 'createProcess' ? name : undefined,
      })
      choose(result.id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Akış güncellenemedi.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-(--border) px-4 py-2">
      <h1 className="sr-only">{t('Akış tasarımı')}</h1>
      <select className={inputClass() + ' min-w-0 max-w-sm'} aria-label={t('Akış ve sürüm')}
        value={workflow.id} disabled={busy} onChange={e => choose(e.target.value)}>
        {workflows.map(w => (
          <option key={w.id} value={w.id}>
            {w.name} / v{w.version ?? 1} / {labels[w.lifecycle ?? 'active']}
          </option>
        ))}
      </select>
      {copy ? (
        <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); change(copy) }}>
          {copy === 'createProcess' && <>
            <select aria-label="Süreç şablonu" value={template} className={inputClass()+' max-w-48'} onChange={e=>setTemplate(e.target.value)}>
              <option value="general">Genel başvuru</option><option value="leave">Yıllık izin</option>
              <option value="support">Teknik destek</option><option value="blank">Boş tuval</option>
            </select>
            <input className={inputClass()+' max-w-48'} aria-label="Süreç açıklaması" placeholder="Süreç açıklaması" value={description} maxLength={300} onChange={e=>describe(e.target.value)}/>
          </>}
          <input aria-label={t('Yeni akış adı')} placeholder={t('Yeni akış adı')} maxLength={80} required
            value={name} onChange={e => setName(e.target.value)} className={inputClass() + ' max-w-48'} />
          <Button type="submit" variant="primary" disabled={busy}>{t('Taslak oluştur')}</Button>
          <Button variant="ghost" onClick={() => setCopy(false)}>{t('Vazgeç')}</Button>
        </form>
      ) : (
        <>
          {workflow.lifecycle === 'draft' ? (
            <Button variant="primary" disabled={busy} onClick={() => change('publish')}>{t('Yayımla')}</Button>
          ) : (
            <Button variant="primary" disabled={busy} onClick={() => change('version')}>{t('Yeni sürüm')}</Button>
          )}
          <Button disabled={busy} onClick={()=>setCopy('createProcess')}>Yeni süreç</Button>
          <Button disabled={busy} onClick={() => setCopy('copy')}>{t('Kopyala')}</Button>
          {workflow.lifecycle !== 'archived' && (
            <Button variant="ghost" disabled={busy} onClick={() => change('archive')}>{t('Arşivle')}</Button>
          )}
        </>
      )}
      {error && <p role="alert" className="basis-full text-xs text-(--rejected)">{error}</p>}
    </header>
  )
}
