import { PackageDialog } from './PackageDialog'
import { permitted } from '../../domain/access'
import { PrintDesigner } from './PrintDesigner'
import { DraftTools } from './DraftTools'
import { t } from '../../lib/i18n'
import { useState } from 'react'
import { useDomainState } from '../../state/useDomainState'
import { roleLabel } from '../../lib/trLabels'
import { sendCommand } from '../../domain/client'
import type { Workflow } from '../../domain/types'
import { useUiStore } from '../../state/uiStore'
import { PathPreview } from './PathPreview'
import { Button } from '../ui/Button'
import { inputClass } from '../ui/controls'

const labels = { draft: t('Taslak'), active: t('Yayında'), archived: t('Arşiv') }

export function WorkflowToolbar({ workflow, workflows, select, reset }: {
  reset:()=>void
  workflow: Workflow
  workflows: Workflow[]
  select: (id: string) => void
}) {
  const {roles,personas} = useDomainState()
  const [packages,showPackages]=useState(false)
  const [print,design]=useState(false)
  const [preview, simulate] = useState(false)
  const [open,show]=useState(false)
  const [access,update]=useState(workflow.audience??{department:'',branch:'',roles:[] as string[]})
  const [name, setName] = useState('')
  const [copy, setCopy] = useState<false|'copy'|'createProcess'>(false)
  const [folder,setFolder]=useState(workflow.folder??'')
  const [template, setTemplate] = useState('general')
  const [description, describe] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function choose(id: string) {
    useUiStore.getState().setSelectedDesignerNodeId(null)
    select(id)
  }

  async function saveAudience() {
    setBusy(true)
    setError('')
    try {
      await sendCommand({action:'audience',workflowId:workflow.id,folder,...access})
      show(false)
    } catch(e) {setError((e as Error).message)} finally {setBusy(false)}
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
              <option value="maintenance">Makine bakımı</option><option value="order">Sipariş formu</option><option value="expense">Masraf bildirimi</option><option value="support">Teknik destek</option><option value="blank">Boş tuval</option>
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
          {workflow.lifecycle==='draft' && <DraftTools workflow={workflow} reset={reset} />}
          {workflow.lifecycle === 'draft' ? (
            <Button variant="primary" disabled={busy} onClick={() => change('publish')}>{t('Yayımla')}</Button>
          ) : (
            <Button variant="primary" disabled={busy} onClick={() => change('version')}>{t('Yeni sürüm')}</Button>
          )}
          {workflow.lifecycle==='draft' && <Button disabled={busy} onClick={()=>show(!open)}>Başlatma yetkisi</Button>}
          {workflow.lifecycle==='draft' && <Button disabled={busy} onClick={()=>design(true)}>Belge tasarla</Button>}
          <Button disabled={busy} onClick={()=>simulate(true)}>Akışı dene</Button>
          <Button disabled={busy} onClick={()=>showPackages(true)}>Süreç paketi</Button>
          <Button disabled={busy} onClick={()=>setCopy('createProcess')}>Yeni süreç</Button>
          <Button disabled={busy} onClick={() => setCopy('copy')}>{t('Kopyala')}</Button>
          {workflow.lifecycle !== 'archived' && (
            <Button variant="ghost" disabled={busy} onClick={() => change('archive')}>{t('Arşivle')}</Button>
          )}
        </>
      )}
      {packages && <PackageDialog workflow={workflow} choose={choose} close={()=>showPackages(false)} canExport={permitted(personas[0],'export')}/>}
      {print && <PrintDesigner workflow={workflow} close={()=>design(false)}/>}
      {preview && <PathPreview workflow={workflow} roles={roles} close={()=>simulate(false)}/>}
      {open && workflow.lifecycle==='draft' && <div className="flex basis-full flex-wrap items-center gap-3 border-t border-(--border) pt-3 text-xs">
        <p className="basis-full text-(--fg-2)">Talep sahibi rolü gerekir. Boş bırakılan ölçütler sınırlama getirmez. Seçilen rollerden biri yeterlidir.</p>
        <p className="basis-full text-(--fg-2)" id="folder-hint">
          Sol menüde alt klasör oluşturmak için klasör adlarını / ile ayırın. Örneğin Bilgi Teknolojileri / Servisler.
        </p>
        <input className={inputClass()+' max-w-48'} aria-label="Katalog klasörü" aria-describedby="folder-hint" placeholder="Katalog klasörü" maxLength={80} value={folder} onChange={e=>setFolder(e.target.value)}/>
        <input className={inputClass()+' max-w-48'} aria-label="Şube" placeholder="Şube" maxLength={80} value={access.branch} onChange={e=>update({...access,branch:e.target.value})}/>
        <input className={inputClass()+' max-w-48'} aria-label="Departman" placeholder="Departman" maxLength={80} value={access.department} onChange={e=>update({...access,department:e.target.value})}/>
        {roles.map(r=><label key={r.id}><input type="checkbox" checked={access.roles.includes(r.name)} onChange={e=>update({...access,roles:e.target.checked?[...access.roles,r.name]:access.roles.filter(v=>v!==r.name)})}/> {roleLabel(r.name)}</label>)}
        <Button disabled={busy} onClick={saveAudience}>Yetkiyi kaydet</Button>
      </div>}
      {error && <p role="alert" className="basis-full text-xs text-(--rejected)">{error}</p>}
    </header>
  )
}
