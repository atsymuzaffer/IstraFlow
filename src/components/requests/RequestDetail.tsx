import { displayFields } from '../../lib/displayFields'
import { team } from '../../domain/client'
import { PrintRequest } from './PrintRequest'
import { FormLayout } from '../requests/FormLayout'
import { fieldVisible } from '../../domain/fields'
import { countLabel, english, t } from '../../lib/i18n'
import { AlertTriangle, CircleDot, Clock3, GitFork, ShieldCheck } from 'lucide-react'
import type { RequestDetailReadModel } from '../../domain/service'
import type { Persona, RequestStatus } from '../../domain/types'
import { formatDateTime, formatTryDetail } from '../../lib/format'
import {FileField} from './FileField'
import {Signed} from './Signature'
import {DataGrid} from '../requests/DataGrid'
import { formatFormFieldValue } from '../../lib/formFields'
import { requestTitle, requestTotal } from '../../lib/requests'
import { requestStatusLabel, roleLabel } from '../../lib/trLabels'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from './StatusBadge'
import { approvalRoleOf, nodeDisplayLabel, nodeTypeLabel } from '../../lib/workflowNodes'
import { ProcessPath } from './ProcessPath'
import { ExecutionTimeline } from './ExecutionTimeline'

function statusSummary(
  status: RequestStatus,
  currentLabel: string | null,
  role: string | null,
): string {
  if (status === 'in-progress') {
    if (english && currentLabel) return role ? `Waiting for ${roleLabel(role)} at ${currentLabel}.` : `Current step: ${currentLabel}.`
    if (role && currentLabel) return `${currentLabel} adımında ${roleLabel(role)} kararı bekleniyor.`
    if (currentLabel) return `${currentLabel} adımında akış devam ediyor.`
    return t('Akış devam ediyor.')
  }
  if (status === 'cancelled') return t('Talep sahibi talebi geri çekti.')
  if (status === 'approved') return t('Talep tüm onay adımlarını tamamladı.')
  if (status === 'rejected') return t('Talep bir onay kararıyla reddedildi ve akış sonlandı.')
  return 'Talep sistem hatasıyla durdu; yeni karar verilemez.'
}

function failureMessage(history: RequestDetailReadModel['history']): string | null {
  const failed = [...history].reverse().find((event) => event.type === 'failed')
  const error = failed?.data?.error
  return typeof error === 'string' && error.trim() !== '' ? error : null
}

interface RequestDetailProps {
  detail: RequestDetailReadModel
  openLinked?: (id:string)=>void
  personas: Persona[]
}

/**
 * Complete request detail surface: immutable submitted values, current
 * execution position, snapshot context, and append-only execution history.
 * It is presentational; all execution facts come from the service read seam.
 */
export function RequestDetail({ detail, personas, openLinked }: RequestDetailProps) {
  const { request, execution, workflow, currentNode, submitter, history } = detail
  const total = requestTotal(request)
  const fields = execution ? displayFields(execution.workflowSnapshot).filter(f=>fieldVisible(f,request.formData)) : []
  const correcting=execution?.returned && execution.status==='running'
  const pending=currentNode?.type==='approval' ? [currentNode.config.role,...currentNode.config.parallel??[]]
    .filter(r=>!execution?.votes?.some(v=>v.role===r)).map(roleLabel) : []
  const role = correcting ? null : pending.length ? pending.join(' / ') : approvalRoleOf(currentNode)
  const currentLabel = correcting ? 'Başvuranda' : currentNode ? nodeDisplayLabel(currentNode) : null
  const error = failureMessage(history)
  const waiting = execution?.status==='running' && currentNode?.type==='automation' && currentNode.config.kind==='fork'
    ? currentNode.config : undefined
  const deadline = waiting?.timeout && execution
    ? formatDateTime(new Date(Date.parse(execution.updatedAt)+waiting.timeout*3600000).toISOString()) : null

  return (
    <div className="mx-auto max-w-[880px] px-7 py-6 max-[720px]:px-4">
      <div className="mb-5 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold tracking-[-0.015em] text-(--fg-1)">
            {requestTitle(request)}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--fg-2)">
            <span title={request.id}>{t('Talep')} #{request.id.slice(-6)}</span>
            {workflow && <span>{workflow.name}</span>}
            {request.sourceId && <span>{t('Önceki talep')} #{request.sourceId.slice(-6)}</span>}
            {submitter && <span>{submitter}</span>}
            <time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time>
          </div>
        </div>
        {team && execution && <PrintRequest request={request} snapshot={execution.workflowSnapshot} name={workflow?.name} submitter={submitter}/>}
        <StatusBadge status={request.status} />
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex gap-3 rounded-lg border border-[color-mix(in_srgb,var(--rejected)_28%,transparent)] bg-[color-mix(in_srgb,var(--rejected)_12%,transparent)] px-4 py-3"
        >
          <AlertTriangle
            size={16}
            strokeWidth={1.5}
            className="mt-0.5 flex-none text-(--rejected)"
            aria-hidden="true"
          />
          <div>
            <p className="text-[13px] font-semibold text-(--fg-1)">Akış sistem hatasıyla durdu</p>
            <p className="mt-0.5 text-xs leading-5 text-(--fg-2)">{error}</p>
          </div>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-(--border) bg-(--border) max-[720px]:grid-cols-1">
        <div className="bg-(--surface) px-4 py-3">
          <div className="mb-0.5 flex items-center gap-1.5 text-xs text-(--fg-2)">
            <CircleDot size={14} strokeWidth={2} aria-hidden="true" />
            {t('Durum')}
          </div>
          <div className="text-[13px] font-medium text-(--fg-1)">
            {requestStatusLabel(request.status)}
          </div>
        </div>
        {total !== null && (
          <div className="bg-(--surface) px-4 py-3">
            <div className="mb-0.5 text-xs text-(--fg-2)">{t('Toplam')}</div>
            <div className="text-[13px] font-semibold text-(--fg-1) tabular-nums">
              {formatTryDetail(total)}
            </div>
          </div>
        )}
        <div className="bg-(--surface) px-4 py-3">
          <div className="mb-0.5 flex items-center gap-1.5 text-xs text-(--fg-2)">
            <Clock3 size={14} strokeWidth={2} aria-hidden="true" />
            {t('Akıştaki konum')}
          </div>
          <div className="text-[13px] font-medium text-(--fg-1)">
            {currentLabel ?? t('Konum kaydı yok')}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-(--fg-2)">
            <span>{nodeTypeLabel(currentNode)}</span>
            {role && <span>{roleLabel(role)}</span>}
          </div>
        </div>
        <div className={`bg-(--surface) px-4 py-3 ${total===null && !waiting?'min-[721px]:col-span-2':''}`}>
          <div className="mb-0.5 flex items-center gap-1.5 text-xs text-(--fg-2)">
            <GitFork size={14} strokeWidth={2} aria-hidden="true" />
            {t('Akış kopyası')}
          </div>
          <div className="text-[13px] font-medium text-(--fg-1)">
            {!execution
              ? 'Yürütme kaydı yok'
              : execution.status === 'running'
                ? t('Gönderim anındaki akışla yürütülüyor')
                : t('Gönderim anındaki akışa göre işlendi')}
          </div>
          {execution && (
            <div className="mt-0.5 flex gap-2 text-xs text-(--fg-2) tabular-nums">
              <span>{countLabel(execution.workflowSnapshot.nodes.length, 'düğüm')}</span>
              <span>{countLabel(execution.workflowSnapshot.edges.length, 'bağlantı')}</span>
            </div>
          )}
        </div>
        {waiting && <div className={`bg-(--surface) px-4 py-3 ${total!==null?'min-[721px]:col-span-2':''}`}>
          <div className="mb-0.5 flex items-center gap-1.5 text-xs text-(--fg-2)">
            <Clock3 size={14} aria-hidden/> Bekleme bitişi
          </div>
          <div className="text-[13px] font-medium text-(--fg-1)">{deadline ?? 'Süre sınırı yok'}</div>
          <p className="mt-0.5 text-xs text-(--fg-2)">Zorunlu kolların tamamlanması bekleniyor.</p>
        </div>}
      </div>

      <div className="mb-6 rounded-lg border border-(--border) bg-(--surface) px-4 py-3">
        <div className="flex items-start gap-3">
          <ShieldCheck
            size={16}
            strokeWidth={1.5}
            className="mt-0.5 flex-none text-(--fg-2)"
            aria-hidden="true"
          />
          <div>
            <p className="text-[13px] font-medium text-(--fg-1)">
              {currentNode?.type==='timer' && execution?.status==='running'
                ? 'Bekleme bitişi — '+formatDateTime(new Date(Date.parse(execution.updatedAt)+currentNode.config.minutes*60000).toISOString())
                : correcting?'Başvuru sahibinin düzeltmesi bekleniyor.':statusSummary(request.status, currentLabel, role)}
            </p>
            <p className="mt-0.5 text-xs leading-5 text-(--fg-2)">
              {t('Tasarımcıda yapılan sonraki değişiklikler bu talebi etkilemez; bu talep gönderim anındaki değişmez akış kopyasına bağlıdır.')}
            </p>
          </div>
        </div>
      </div>

      <section className="mb-6" aria-labelledby="request-form-data">
        <h3 id="request-form-data" className="mb-2.5 text-[13px] font-semibold text-(--fg-1)">
          {t('Gönderilen form bilgileri')}
        </h3>
        {fields.length === 0 ? (
          <div className="rounded-lg border border-dashed border-(--border) px-5 py-8 text-center">
            <p className="text-[13px] text-(--fg-2)">Bu talebin form alanı kaydı bulunamadı.</p>
          </div>
        ) : (
          <FormLayout fields={fields} detail>
            {field => <>
                <div className="mb-0.5 text-xs text-(--fg-2)">{field.label}</div>
                <div
                  className={`text-[13px] whitespace-pre-wrap text-(--fg-1) ${
                    field.type === 'number' ? 'font-medium tabular-nums' : ''
                  }`}
                >
                  {field.widget==='attachment'?<FileField value={String(request.formData[field.key]??'')}/>:
                  field.widget==='signature' && request.formData[field.key]?<Signed value={String(request.formData[field.key])}/>:
                  field.type==='grid'?<DataGrid tools={field.tools} label={field.label} columns={field.grid??[]} text={String(request.formData[field.key]??'')}/>:
                  formatFormFieldValue(field, request.formData[field.key], request.lookupLabels?.[field.key])}
                </div>
            </>}
          </FormLayout>
        )}
      </section>

      {execution && <ProcessPath execution={execution} openLinked={openLinked}/>}

      <section aria-labelledby="request-history">
        <div className="mb-2.5 flex items-baseline justify-between gap-3">
          <h3 id="request-history" className="text-[13px] font-semibold text-(--fg-1)">
            {t('İşlem geçmişi')}
          </h3>
          <span className="text-[11px] font-medium text-(--fg-3) tabular-nums">
            {countLabel(history.length, 'kayıt')}
          </span>
        </div>
        {execution ? (
          <ExecutionTimeline execution={execution} history={history} personas={personas} />
        ) : (
          <EmptyState icon={Clock3}>
            Bu talep için yürütme kaydı bulunamadı; geçmiş görüntülenemiyor.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
