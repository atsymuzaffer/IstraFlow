import { decisionCaptions } from '../../domain/captions'
import { displayFields } from '../../lib/displayFields'
import { hasRole } from '../../domain/access'
import { PrintRequest } from '../requests/PrintRequest'
import { FormLayout } from '../requests/FormLayout'
import { english, t } from '../../lib/i18n'
import { useState } from 'react'
import { Check, ClipboardList, X } from 'lucide-react'
import { computedFormFieldValue, isRequired, nodeById } from '../../domain/engine'
import type { HistoryEvent } from '../../domain/types'
import type { InboxItem } from '../../lib/inbox'
import { formatRequestTime } from '../../lib/format'
import { fieldVisible, reviewable } from '../../domain/fields'
import { ExecutionTimeline } from '../requests/ExecutionTimeline'
import { FieldControl } from '../requests/NewRequestPanel'
import { useDomainState } from '../../state/useDomainState'
import { team } from '../../domain/client'
import {FileField} from '../requests/FileField'
import {Signed} from '../requests/Signature'
import {DataGrid} from '../requests/DataGrid'
import { formatFormFieldValue } from '../../lib/formFields'
import { requestTitle } from '../../lib/requests'
import { roleLabel } from '../../lib/trLabels'
import { Button } from '../ui/Button'
import { textareaClass } from '../ui/controls'
import { PendingBadge } from './PendingBadge'

function commentOf(event: HistoryEvent): string | null {
  const comment = event.data?.comment
  return typeof comment === 'string' && comment.trim() !== '' ? comment : null
}

interface ApprovalDetailProps {
  item: InboxItem
  decisions: HistoryEvent[]
  onDecide: (decision: 'approve' | 'reject' | 'return', comment?: string, edits?: Record<string,string>,code?:string) => Promise<void>
  onOpenRequest: (requestId: string) => void
}

/**
 * Decision panel for one parked Approval. It renders request context and
 * dispatches the decision intent; all authorization and transition rules stay
 * in the workflow service.
 */
export function ApprovalDetail({
  item,
  decisions,
  onDecide,
  onOpenRequest,
}: ApprovalDetailProps) {
  const [edits,setEdits] = useState<Record<string,string>>({})
  const {historyEvents,personas}=useDomainState()
  const captions=decisionCaptions(item.node.config,english)
  const availableActions=captions.actions?.filter(a=>!a.requiredRole || hasRole(personas[0],a.requiredRole))
  const history=historyEvents.filter(h=>h.executionId===item.execution.id)
  const [sending, setSending] = useState(false)
  const [comment, setComment] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const current = {...item.request.formData,...edits}
  const fields = displayFields(item.execution.workflowSnapshot).filter(f=>fieldVisible(f,current))
  const waitingLabel = english ? 'Awaiting approval' : `${item.node.label ?? 'Onay'} bekliyor`

  async function submitDecision(decision: 'approve' | 'reject' | 'return',code?:string) {
    if (sending) return
    if(document.querySelector('[data-uploading]')){setCommentError('Dosyanın yüklenmesini bekleyin.');return}
    const trimmed = comment.trim()
    const custom=item.node.config.actions?.find(a=>a.code===code)
    if(custom?.reason && !trimmed){setCommentError(english?'Enter a reason for this action.':'Bu işlem için gerekçe zorunludur.');return}
    if(custom?.required.some(k=>!String(current[k]??'').trim())){
      setCommentError((english?'Required fields — ':'Zorunlu alanlar — ')+custom.required.map(k=>fields.find(f=>f.key===k)?.label??k).join(', '))
      return
    }
    if (decision !== 'approve' && trimmed === '') {
      setCommentError(decision==='return'?(english?'Enter a reason for returning the request.':'İade gerekçesi zorunludur.'):t('Reddetme açıklaması zorunludur.'))
      return
    }
    setCommentError(null)
    setSending(true)
    try {
      await onDecide(decision, trimmed || undefined, decision === 'approve' ? edits : undefined,code)
    } finally {
      setSending(false)
    }
  }

  return (
    <fieldset className="min-w-0 px-7 py-6" disabled={sending} aria-busy={sending}>
      <div className="mb-5 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold break-words tracking-[-0.015em] text-(--fg-1)">
            {requestTitle(item.request)}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--fg-2)">
            <span>{t('Talep')} #{item.request.id.slice(-6)}</span>
            {item.workflow && <span>{item.workflow.name}</span>}
            {item.submitter && <span>{item.submitter}</span>}
            <span>{formatRequestTime(item.request.createdAt)}</span>
          </div>
        </div>
        <div className="flex flex-none flex-col items-end gap-2">
          {team && <PrintRequest request={item.request} snapshot={item.execution.workflowSnapshot} name={item.workflow?.name} submitter={item.submitter}/>}
          <PendingBadge>{waitingLabel}</PendingBadge>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenRequest(item.request.id)}
          >
            <ClipboardList size={14} aria-hidden="true" />
            {t('Taleplerde aç')}
          </Button>
        </div>
      </div>

      <div className="mb-5 rounded-lg border border-(--border) bg-(--surface) px-4 py-3">
        <div className="text-xs text-(--fg-2)">{t('Akıştaki konum')}</div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-[13px] font-semibold text-(--fg-1)">
            {item.node.label ?? 'Onay'}
          </span>
          <span className="text-[11px] font-medium text-(--node-approval)">
            {t('Onay düğümü')}
          </span>
        </div>
        <div className="mt-0.5 text-xs text-(--fg-2)">
          {t('Yetkili rol')}: {roleLabel(item.approval.role)}
          {!!item.node.config.parallel?.length && <p>{item.node.config.firstResponse?'İlk karar yeterli':(item.execution.votes?.length??0)+' / '+(item.node.config.quorum ?? 1+item.node.config.parallel.length)+' onay alındı'}</p>}
          {team && <p>{t('Son tarih')} — {new Date(Date.parse(item.execution.updatedAt)+(item.node.config.deadline??24)*3600000).toLocaleString(english?'en-GB':'tr')}</p>}
        </div>
      </div>

      <section className="mb-5" aria-labelledby="approval-form-data">
        <h3 id="approval-form-data" className="mb-2.5 text-[13px] font-semibold text-(--fg-1)">
          {t('Talep bilgileri')}
        </h3>
        <FormLayout fields={fields} detail>
            {field => <>
              {(field.type==='grid' || !reviewable(field,item.request.formData,item.node.config.editable)) && <div className="mb-0.5 text-xs text-(--fg-2)">{field.label}</div>}
              <div
                className={`text-[13px] text-(--fg-1) ${
                  field.type === 'number' ? 'font-medium tabular-nums' : ''
                }`}
              >
                {field.type==='grid' ? <DataGrid tools={field.tools} label={field.label} columns={field.grid??[]} text={String(current[field.key]??'')} review
                  onChange={reviewable(field,item.request.formData,item.node.config.editable)?v=>setEdits({...edits,[field.key]:v}):undefined}/> :
                  reviewable(field,item.request.formData,item.node.config.editable) && !field.computed && field.type!=='lookup' ?
                  <FieldControl upload={team} fields={fields} field={{...field, required:isRequired(field,fields,current)}} value={edits[field.key]??String(item.request.formData[field.key]??'')} onChange={v=>setEdits({...edits,[field.key]:v})}/>
                  : field.widget==='attachment'?<FileField value={String(current[field.key]??'')}/>
                  : field.widget==='signature' && current[field.key]?<Signed value={String(current[field.key])}/>
                  : formatFormFieldValue(field, field.computed ? computedFormFieldValue(field,current,fields) ?? undefined : current[field.key],item.request.lookupLabels?.[field.key])}
              </div>
            </>}
          </FormLayout>
      </section>

      {team && <details open className="mb-5">
        <summary className="mb-3 cursor-pointer font-semibold">{t('Akış geçmişi')} ({history.length})</summary>
        <ExecutionTimeline execution={item.execution} history={history} personas={personas}/>
      </details>}
      {!team && decisions.length > 0 && (
        <section className="mb-5" aria-labelledby="approval-previous-decisions">
          <h3 id="approval-previous-decisions" className="mb-2.5 text-[13px] font-semibold text-(--fg-1)">
            {t('Önceki kararlar')}
          </h3>
          <div className="flex flex-col gap-2">
            {decisions.map((event) => {
              const nodeLabel =
                nodeById(item.execution.workflowSnapshot, event.nodeId ?? null)?.label ??
                'Onay'
              const verb = typeof event.data?.actionLabel==='string' ? event.data.actionLabel : english ? (event.type === 'approved' ? 'approved' : 'rejected') : event.type === 'approved' ? 'onayladı' : 'reddetti'
              const decisionComment = commentOf(event)
              return (
                <div
                  key={event.id}
                  className="flex items-center gap-2.5 rounded-md border border-(--border) bg-(--surface) px-3 py-2.5 text-xs"
                >
                  <span
                    aria-hidden="true"
                    className={`size-2 flex-none rounded-full ${
                      event.type === 'approved' ? 'bg-(--approved)' : 'bg-(--rejected)'
                    }`}
                  />
                  <span className="min-w-0 flex-1 leading-5 text-(--fg-2)">
                    <span className="font-medium text-(--fg-1)">{event.actor}</span> {nodeLabel}{' '}
                    {english ? '' : 'kararını '}{verb}
                    {decisionComment && <>: “{decisionComment}”</>}
                  </span>
                  <span className="flex-none text-(--fg-2)">
                    {formatRequestTime(event.at)}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="approval-decision">
        <h3 id="approval-decision" className="mb-2.5 text-[13px] font-semibold text-(--fg-1)">
          {t('Kararınız')}
        </h3>
        <label htmlFor="decision-comment" className="mb-1.5 block text-xs font-medium text-(--fg-2)">
          {t('Karar açıklaması')}
        </label>
        <textarea
          id="decision-comment"
          value={comment}
          onChange={(event) => {
            setComment(event.target.value)
            if (commentError) setCommentError(null)
          }}
          placeholder={t('Karar açıklaması (reddetme kararında zorunlu)')}
          aria-invalid={Boolean(commentError) || undefined}
          aria-describedby={
            commentError
              ? 'decision-comment-error decision-comment-help'
              : 'decision-comment-help'
          }
          className={textareaClass(Boolean(commentError))}
        />
        {commentError && (
          <p id="decision-comment-error" className="mt-1 text-xs leading-4 text-(--rejected)">
            {commentError}
          </p>
        )}
        <p id="decision-comment-help" className="mt-1.5 text-xs leading-5 text-(--fg-2)">
          {t('Reddetme kararlarında açıklama zorunludur; talep sahibi reddin nedenini burada görür.')}
        </p>
        {availableActions?.some(a=>a.reason) && <p className="mt-1 text-xs text-(--fg-2)">
          {t('Gerekçe isteyen işlemler')} — {availableActions.filter(a=>a.reason).map(a=>a.label).join(', ')}
        </p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="danger" onClick={() => submitDecision('reject')}>
            <X size={14} aria-hidden="true" />
            {captions.reject}
          </Button>
          {team && item.node.config.returnLabel && !history.some(h=>h.type==='sql-written' || (h.type==='automated' && item.execution.workflowSnapshot.nodes.some(n=>n.id===h.nodeId && n.type==='automation' && ['fork','http'].includes(n.config.kind)))) &&
            <Button onClick={()=>submitDecision('return')}>{captions.back}</Button>}
          {team && availableActions?.map(action=><Button key={action.code} onClick={()=>submitDecision('approve',action.code)}>{action.label}</Button>)}
          <Button variant="primary" className="ml-auto"  onClick={() => submitDecision('approve')}>
            <Check size={14} aria-hidden="true" />
            {captions.approve}
          </Button>
        </div>
        <p className="mt-2.5 text-[11px] leading-4 text-(--fg-2)">
          {t('Kararınız işlem geçmişine kaydedilir. Reddedilen talepler yeniden açılamaz.')}
        </p>
        {sending && <p role="status" className="mt-2 text-xs text-(--fg-2)">{t('Kaydediliyor…')}</p>}
      </section>
    </fieldset>
  )
}
