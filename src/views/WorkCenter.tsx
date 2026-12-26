import { useState } from 'react'
import { ArrowUpRight, Inbox, Plus, Workflow } from 'lucide-react'
import { ViewHeader } from '../components/shell/ViewHeader'
import { Button } from '../components/ui/Button'
import { inputClass } from '../components/ui/controls'
import { useUiStore } from '../state/uiStore'
import { useDomainState } from '../state/useDomainState'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { hasRole, inAudience } from '../domain/access'
import { listPendingApprovals, overdue } from '../domain/engine'
import { requestTitle } from '../lib/requests'
import { requestStatusLabel } from '../lib/trLabels'
import { buildInboxItems } from '../lib/inbox'
import { t } from '../lib/i18n'

const panel = 'rounded-lg border border-(--border) bg-(--bg-sidebar) p-4 space-y-3'
const row = 'flex w-full items-center justify-between gap-3 rounded-md border border-(--border) bg-(--surface) p-3 text-left hover:border-(--border-hover)'
export function WorkCenter() {
  const state = useDomainState()
  const {persona} = useSelectedPersona()
  const {startProcess, setView, setSelectedApprovalExecutionId, openRequest} = useUiStore()
  const [query,search] = useState('')
  if (!persona) return null
  const canStart = hasRole(persona,'Requester')
  const items = buildInboxItems(state,listPendingApprovals(state, persona.role, persona.id))
  const corrections=state.requests.filter(r=>r.ownerId===persona.id && state.executions.some(e=>e.requestId===r.id && e.returned && e.status==='running'))
  const catalog = state.workflows.filter(w => inAudience(persona,w) && (!w.lifecycle || w.lifecycle==='active') && w.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')))
  const events = [...state.historyEvents].reverse()
  const recent = [...new Map(events.map(event => [event.executionId,state.executions.find(e=>e.id===event.executionId)])).values()].slice(0,10)
  return <>
    <ViewHeader title={t('İş merkezim')} actions={canStart && <Button variant="primary" onClick={()=>startProcess()}><Plus size={14}/>{t('Yeni Talep')}</Button>}/>
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{persona.name}</h2>
          <span className="text-xs text-(--fg-2)">{new Date().toLocaleDateString(document.documentElement.lang,{dateStyle:'long'})}</span>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className={panel}>
            <h3 className="flex items-center gap-2 font-semibold"><Inbox size={16}/>{t('Bekleyen işlerim')} <span className="ml-auto text-(--pending)">{items.length+corrections.length}</span></h3>
            {corrections.map(r=><button key={r.id} className={row} onClick={()=>openRequest(r.id)}><span>{requestTitle(r)}</span><span>Düzeltme bekliyor</span></button>)}
            {!items.length && !corrections.length && <p className="py-4 text-center text-(--fg-2)">{t('Bekleyen işiniz yok.')}</p>}
            {items.map(item=><div key={item.execution.id} className={row}>
              <div className="min-w-0 break-words"><p className="font-medium">{requestTitle(item.request)}</p>
                <p className="text-xs text-(--fg-2)">{item.node.label} / {item.submitter}</p>
                <span className={overdue(item.approval.parkedAt,undefined,item.approval.deadline) ? 'text-xs text-(--pending)' : 'text-xs text-(--fg-2)'}>{overdue(item.approval.parkedAt,undefined,item.approval.deadline) && 'Gecikti / '}{new Date(item.approval.parkedAt).toLocaleString('tr')}</span>
              </div>
              <Button onClick={()=>{setView('inbox');setSelectedApprovalExecutionId(item.execution.id)}}>{t('İşleme al')}</Button>
            </div>)}
          </div>
          {canStart && <div className={panel}>
            <h3 className="flex items-center gap-2 font-semibold"><Workflow size={16}/>{t('Süreç kataloğu')}</h3>
            <input className={inputClass()} aria-label={t('Süreç ara')} placeholder={t('Süreç ara')} value={query} onChange={e=>search(e.target.value)}/>
            {catalog.map(w=><button key={w.id} className={row} onClick={()=>startProcess(w.id)}>
              <span className="min-w-0 break-words">{w.name}<span className="block text-xs text-(--fg-2)">{w.description}</span></span><ArrowUpRight size={16}/>
            </button>)}
            {!catalog.length && <p>{t('Henüz kayıt yok.')}</p>}
          </div>}
          <div className={panel+(canStart?' lg:col-span-2':'')}>
            <h3 className="font-semibold">{t('Son hareketler')}</h3>
            {!recent.length && <p className="text-(--fg-2)">{t('Henüz kayıt yok.')}</p>}
            {recent.map(e=>{
              const r=state.requests.find(r=>r.id===e?.requestId)
              if (!r || !e) return null
              const last=events.find(h=>h.executionId===e.id && h.actor!=='system')
              return <button key={r.id} className={row} onClick={()=>openRequest(r.id)}>
                <span className="min-w-0 break-words">{requestTitle(r)}<span className="block text-xs text-(--fg-2)">{last?.actor} / {new Date(last?.at ?? e.updatedAt).toLocaleString('tr')}</span></span>
                <span className="shrink-0 text-xs">{requestStatusLabel(r.status)}</span></button>
            })}
          </div>
        </div>
      </div>
    </div>
  </>
}
