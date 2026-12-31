import { displayFields } from '../../lib/displayFields'
import { english, t } from '../../lib/i18n'
import type {
  ConditionOperator,
  Execution,
  HistoryEvent,
  Persona,
  WorkflowNode,
} from '../../domain/types'
import { nodeById, toNumber } from '../../domain/engine'
import { formatDateTime, formatTryDetail } from '../../lib/format'
import {
  formatNumericValue,
  isMonetaryFieldKey,
} from '../../lib/formFields'
import { nodeDisplayLabel } from '../../lib/workflowNodes'
import { roleLabel } from '../../lib/trLabels'

const NODE_DOT_VARS: Record<WorkflowNode['type'], string> = {
  automation:'var(--node-approval)', timer:'var(--node-condition)', notify:'var(--node-form)',
  sql:'var(--node-form)', start: 'var(--node-start)',
  form: 'var(--node-form)',
  condition: 'var(--node-condition)',
  approval: 'var(--node-approval)',
  end: 'var(--node-end)',
}

const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  eq: t('eşittir'),
  neq: t('eşit değildir'),
  gt: t('büyüktür'),
  gte: t('büyük veya eşittir'),
  lt: t('küçüktür'),
  lte: t('küçük veya eşittir'),
  contains: t('içerir'),
}

function eventColor(event: HistoryEvent, execution: Execution): string {
  if (event.type === 'approved' || event.type === 'completed') return 'var(--approved)'
  if (event.type === 'rejected' || event.type === 'failed') return 'var(--rejected)'
  if (event.type === 'submitted') return 'var(--fg-3)'
  const node = nodeById(execution.workflowSnapshot, event.nodeId ?? null)
  return node ? NODE_DOT_VARS[node.type] : 'var(--fg-4)'
}

function actorLabel(event: HistoryEvent, personas: Persona[]): string {
  if (event.actor === 'system') return t('sistem')
  const persona = personas.find((candidate) => event.actorId ? candidate.id === event.actorId : candidate.name === event.actor)
  return persona ? `${event.actor} (${roleLabel(persona.role)})` : event.actor
}

function nodeLabel(execution: Execution, nodeId: string | undefined): string {
  return nodeDisplayLabel(nodeById(execution.workflowSnapshot, nodeId ?? null))
}

function formatConditionValue(value: unknown, monetary: boolean): string {
  const numeric = toNumber(value)
  if (numeric !== null && monetary) return formatTryDetail(numeric)
  if (numeric !== null) return formatNumericValue(numeric)
  return String(value)
}

function conditionExplanation(event: HistoryEvent, execution: Execution): string | null {
  const node = nodeById(execution.workflowSnapshot, event.nodeId ?? null)
  if (!node || node.type !== 'condition') return null

  const fields = displayFields(execution.workflowSnapshot)
  const field = fields.find((candidate) => candidate.key === node.config.rule.field)
  const fieldLabel = field?.label ?? node.config.rule.field
  const monetary = isMonetaryFieldKey(node.config.rule.field)
  const operator = OPERATOR_LABELS[node.config.rule.operator]
  const expected = formatConditionValue(node.config.rule.value, monetary)
  const matched = event.data?.matched === true
  const branchLabel = typeof event.data?.branch === 'string' ? event.data.branch : null
  const edge =
    branchLabel === null
      ? undefined
      : execution.workflowSnapshot.edges.find(
          (candidate) =>
            candidate.sourceNodeId === node.id && candidate.label === branchLabel,
        )
  const target = nodeById(execution.workflowSnapshot, edge?.targetNodeId ?? null)
  if (node.config.group) {
    const results = Array.isArray(event.data?.results) ? event.data.results : []
    const clauses = [node.config.rule, ...node.config.group.rules].map((rule, index) => {
      const field = fields.find(candidate => candidate.key === rule.field)
      const expected = formatConditionValue(rule.value, !!field?.money || isMonetaryFieldKey(rule.field))
      const mark = results[index] === true ? '✓ ' : results[index] === false ? '✕ ' : ''
      return mark + (field?.label ?? rule.field) + ' ' + OPERATOR_LABELS[rule.operator] + ' ' + expected
    })
    const mode = node.config.group.mode === 'all' ? (english ? ' AND ' : ' VE ') : (english ? ' OR ' : ' VEYA ')
    const result = english ? (matched ? 'Matched' : 'Unmatched') : (matched ? 'Sağlandı' : 'Sağlanmadı')
    return clauses.join(mode) + ' · ' + result + (target?.label ? ' → ' + target.label : '')
  }
  if (english) {
    const result = matched ? 'Condition met' : 'Condition not met'
    return `${result} (${fieldLabel} ${operator} ${expected}).${target?.label ? ' Next step: ' + target.label : ''}`
  }
  const targetText = target?.label
    ? ` Akış ${target.label} adımına yönlendi.`
    : branchLabel === null
      ? ' Uygun bir dal bulunamadı.'
      : ''

  return `${fieldLabel} için “${operator} ${expected}” koşulu ${matched ? 'sağlandı' : 'sağlanmadı'}.${targetText}`
}

function eventTitle(event: HistoryEvent, execution: Execution): string {
  const label = nodeLabel(execution, event.nodeId)
  const step = nodeById(execution.workflowSnapshot, event.nodeId ?? null)
  if (step?.type==='automation' && event.type==='rejected') return label+' / Bağlı iş reddedildi'
  if (step?.type==='approval') {
    if(event.type==='approved' && event.data?.actionLabel)return label+' / '+event.data.actionLabel
    if (event.type==='approved' && step.config.approveLabel) return label+' / '+step.config.approveLabel+' (onaylandı)'
    if (event.type==='rejected' && step.config.rejectLabel) return label+' / '+step.config.rejectLabel+' (reddedildi)'
    if (event.type==='node-entered' && step.config.quorum) return label+' / '+(1+(step.config.parallel?.length??0))+' rolden '+step.config.quorum+' onay gerekli'
    if (event.type==='node-entered' && (step.config.approveLabel || step.config.rejectLabel || step.config.parallel?.length)) return label+' / '+[step.config.role,...step.config.parallel??[]].map(roleLabel).join(', ')
  }
  switch (event.type) {
    case 'automated':return label+' / '+event.data?.outcome
    case 'returned': return 'Düzeltme için başvurana iade edildi'
    case 'corrected': return 'Başvuru düzeltildi ve süreç yeniden başladı'
    case 'timer-fired': return label+' süresi doldu'
    case 'sql-written': return 'SQL / '+event.data?.operation+' tamamlandı'
    case 'cancelled':
      return t('Talep geri çekildi')
    case 'attached':
      return t('Dosya eklendi')
    case 'claimed':
      return 'Görev üstlenildi'
    case 'delegated':
      return t('Onay devredildi') + ' (' + event.data?.recipient + ')'
    case 'commented':
      return t('Yorum eklendi')
    case 'submitted':
      return t('Talep oluşturuldu')
    case 'node-entered': {
      const node = nodeById(execution.workflowSnapshot, event.nodeId ?? null)
      if (!node) return 'Akış ilerledi'
      if (node.type === 'timer') return label+' / '+node.config.minutes+' dakikalık bekleme başladı'
      if (node.type === 'notify') return 'Başvurana bildirim — '+node.config.message
      if (node.type === 'automation') return label + ' işlemi başladı'
      if (node.type === 'sql') return label+' adımına geçildi'
      if (node.type === 'start') return t('Akış başlatıldı')
      if (node.type === 'form') return t('Form bilgileri işlendi')
      if (node.type === 'condition') return english ? `${label} evaluated` : `${label} değerlendirildi`
      if (node.type === 'approval') return english ? `${label} pending` : `${label} bekleniyor`
      return t('Bitiş düğümüne ulaşıldı')
    }
    case 'approved':
      return english ? `${label} approved` : `${label} kararı: onaylandı`
    case 'rejected':
      return english ? `${label} rejected` : `${label} kararı: reddedildi`
    case 'completed':
      return t('Akış tamamlandı')
    case 'failed':
      return t('Süreç hatası')
  }
}

function eventDetail(event: HistoryEvent, execution: Execution): string | null {
  const error = event.data?.error
  if (typeof error === 'string' && error.trim() !== '') return error
  const comment = event.data?.comment
  if (typeof comment === 'string' && comment.trim() !== '') return `“${comment}”`
  if (event.type === 'node-entered') return conditionExplanation(event, execution)
  if (event.type === 'completed') return t('Talep tüm onay adımlarını tamamladı.')
  return null
}

interface ExecutionTimelineProps {
  execution: Execution
  history: HistoryEvent[]
  personas: Persona[]
}

/**
 * Append-only Execution History timeline (DESIGN.md §11). It renders only
 * real engine events in chronological order; pending state is communicated by
 * highlighting the current node-entered event, not by fabricating an event.
 */
export function ExecutionTimeline({
  execution,
  history,
  personas,
}: ExecutionTimelineProps) {
  const lastSeq = history.filter(e => e.type === 'node-entered').at(-1)?.seq ?? 0

  if (history.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-(--border) px-5 py-8 text-center">
        <p className="text-[13px] text-(--fg-2)">
          Bu talep için henüz işlem geçmişi kaydı yok.
        </p>
      </div>
    )
  }

  return (
    <ol className="relative ml-1.5 flex flex-col before:absolute before:top-2.5 before:bottom-2.5 before:left-[3.5px] before:w-px before:bg-(--border)">
      {history.map((event) => {
        const detail = eventDetail(event, execution)
        const current =
          execution.status === 'running' &&
          event.type === 'node-entered' &&
          event.nodeId === execution.currentNodeId &&
          event.seq === lastSeq
        return (
          <li key={event.id} className="relative py-2 pl-6 first:pt-0 last:pb-0">
            <span
              aria-hidden="true"
              className={`absolute top-[13px] left-0 size-2 rounded-full border-2 bg-(--bg) ${
                current ? 'shadow-accent-ring' : ''
              }`}
              style={{ borderColor: eventColor(event, execution) }}
            />
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={`text-[13px] font-medium ${
                  current ? 'text-(--accent)' : 'text-(--fg-1)'
                }`}
              >
                {eventTitle(event, execution)}
              </span>
              <span className="text-xs text-(--fg-2)">{actorLabel(event, personas)}</span>
              <time
                dateTime={event.at}
                className="ml-auto text-[11px] leading-3.5 font-medium text-(--fg-3)"
              >
                {formatDateTime(event.at)}
              </time>
            </div>
            {event.type === 'attached' && typeof event.data?.fileId === 'string' && (
              <a className="wrap-anywhere text-xs underline" download
                href={'/api/files/' + encodeURIComponent(event.data.fileId)}>
                {String(event.data.name)}
              </a>
            )}
            {event.type==='node-entered' && event.data?.assignmentChecked===true && <p className="text-xs text-(--fg-2)">
              {event.data.routing==='department'?'Aynı departman':event.data.routing==='branch'?'Aynı şube':'Doğrudan amir'}
              {!event.data.recipient && ' · Uygun kişi bulunamadı, rol havuzunda'}
            </p>}
            {event.type==='node-entered' && typeof event.data?.recipient==='string' && <p className="text-xs text-(--fg-2)">Atanan kişi — {event.data.recipient}</p>}
            {typeof event.data?.role==='string' && <p className="text-xs text-(--fg-2)">{roleLabel(event.data.role)}</p>}
            {Array.isArray(event.data?.changed) && <p className="text-xs text-(--fg-2)">Güncellenen alanlar — {event.data.changed.join(', ')}</p>}
            {detail && (
              <p className="mt-1 max-w-[75ch] wrap-anywhere text-xs leading-5 text-(--fg-2)">
                {detail}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}
