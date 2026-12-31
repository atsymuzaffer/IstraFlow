import { english, t } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { ArrowLeft, Inbox } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'
import { Button } from '../components/ui/Button'
import { Toast } from '../components/ui/Toast'
import { ViewHeader } from '../components/shell/ViewHeader'
import { ApprovalRow } from '../components/inbox/ApprovalRow'
import { ApprovalDetail } from '../components/inbox/ApprovalDetail'
import { QueueControls } from '../components/inbox/QueueControls'
import { emptyQueueFilter, queuePage } from '../lib/taskQueue'
import { actions, sendCommand, team, workflowService } from '../domain/client'
import { buildInboxItems, decisionEvents } from '../lib/inbox'
import { useDomainState } from '../state/useDomainState'
import { useSelectedPersona } from '../state/useSelectedPersona'
import { useUiStore } from '../state/uiStore'
import { roleLabel } from '../lib/trLabels'
import type { Execution } from '../domain/types'

type ToastState = {
  kind: 'success' | 'error'
  message: string
} | null

function decisionMessage(decision: 'approve' | 'reject', execution: Execution): string {
  if (decision === 'reject') {
    return t('Red kararı kaydedildi. Talep reddedildi.')
  }
  if (execution.status === 'approved') {
    return t('Onay kaydedildi. Talep onaylandı.')
  }
  if (execution.status === 'failed') {
    return 'Onay kaydedildi ancak akış hata verdi; talep ayrıntısından nedeni inceleyin.'
  }
  const node = execution.workflowSnapshot.nodes.find(
    (candidate) => candidate.id === execution.currentNodeId,
  )
  if (node?.type === 'approval') {
    if (execution.votes?.length) return 'Onay kaydedildi. Diğer rollerin kararı bekleniyor.'
    if (english) return `Approval recorded. Next step: ${roleLabel(node.config.role)}.`
    return `Onay kaydedildi. Sıradaki onay: ${roleLabel(node.config.role)}.`
  }
  return t('Onay kaydedildi. Talep akışta ilerledi.')
}

/**
 * Persona-filtered approval Inbox. The queue itself is derived by the
 * service/engine from running Executions parked on Approval nodes; React only
 * joins read models and dispatches decision intents.
 */
export function InboxView() {
  const state = useDomainState()
  const { persona } = useSelectedPersona()
  const setView = useUiStore((s) => s.setView)
  const openRequest = useUiStore((s) => s.openRequest)
  const selectedExecutionId = useUiStore((s) => s.selectedApprovalExecutionId)
  const setSelectedExecutionId = useUiStore((s) => s.setSelectedApprovalExecutionId)
  const syncSelectedExecutionId = useUiStore((s) => s.syncSelectedApprovalExecutionId)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(
    () => selectedExecutionId !== null,
  )
  const [filter, setFilter] = useState(emptyQueueFilter)
  const [toast, setToast] = useState<ToastState>(null)

  const pendingApprovals = persona
    ? workflowService.listPendingApprovals(persona.role, persona.id)
    : []
  const items = buildInboxItems(state, pendingApprovals)
  // In team mode never put a second decision under the previous task's buttons.
  const selected = items.find((item) => item.approval.executionId === selectedExecutionId)
    ?? (team ? null : items[0] ?? null)
  const visibleExecutionId = selected?.approval.executionId ?? null
  const result = team ? queuePage(items, filter, selected) : null
  const shown = result?.rows ?? items
  const detailVisible = selected && shown.includes(selected)
  const showMobileDetail = (mobileDetailOpen && !!detailVisible) || items.length === 0

  useEffect(() => {
    if (visibleExecutionId !== selectedExecutionId) {
      syncSelectedExecutionId(visibleExecutionId)
    }
  }, [visibleExecutionId, selectedExecutionId, syncSelectedExecutionId])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timeout)
  }, [toast])

  async function handleDecision(decision: 'approve' | 'reject' | 'return', comment?: string, edits?:Record<string,string>,code?:string) {
    if (!selected || !persona) return
    const input = {
      executionId: selected.approval.executionId,
      actor: persona, edits, code,
      comment,
    }

    try {
      if (decision==='return') {
        await sendCommand({action:'returnForCorrection',executionId:input.executionId,comment})
        setToast({kind:'success',message:'Başvuru düzeltmeye gönderildi.'})
        return
      }
      const execution =
        decision === 'approve'
          ? await actions.approve(input)
          : await actions.reject(input)
      setToast({
        kind: execution.status === 'failed' ? 'error' : 'success',
        message: decisionMessage(decision, execution),
      })
    } catch (error) {
      setToast({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Karar kaydedilemedi.',
      })
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader
        title={t('Onaylar')}
        meta={
          <span className="text-xs text-(--fg-2) tabular-nums">
            {items.length} {t('bekleyen onay')}
          </span>
        }
      />

      <div className="flex min-h-0 flex-1 max-[1023px]:flex-col">
        <div
          role="region"
          aria-label={t('Onay listesi')}
          className={`flex w-[380px] flex-none flex-col border-r border-(--border) bg-(--bg-sidebar) max-[1279px]:w-[320px] max-[1023px]:w-full max-[1023px]:border-r-0 ${
            showMobileDetail ? 'max-[1023px]:hidden' : ''
          }`}
        >
          <div className="flex-none px-4 pt-3.5 pb-2.5">
            <h2 className="text-[13px] font-semibold text-(--fg-1)">
              {t('Bekleyen onaylar')}
            </h2>
            <p className="mt-0.5 text-xs text-(--fg-2)">
              {t('Rolünüz')}: {persona ? roleLabel(persona.role) : t('Bilinmiyor')}
            </p>
            {result && items.length > 0 && (
              <div className="mt-3">
                <QueueControls result={result} filter={filter} onChange={setFilter} />
              </div>
            )}
          </div>
          <div key={result?.page} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-2 pb-3">
            {shown.map((item) => (
              <ApprovalRow
                key={item.approval.executionId}
                item={item}
                selected={selected?.approval.executionId === item.approval.executionId}
                onSelect={() => {
                  setSelectedExecutionId(item.approval.executionId)
                  setMobileDetailOpen(true)
                }}
              />
            ))}
          </div>
        </div>

        <div
          role="region"
          aria-label={t('Onay ayrıntısı')}
          className={`flex min-w-0 flex-1 flex-col ${
            showMobileDetail ? '' : 'max-[1023px]:hidden'
          }`}
        >
          {mobileDetailOpen && detailVisible && (
            <div className="hidden flex-none items-center border-b border-(--border) px-2 py-1.5 max-[1023px]:flex">
              <Button variant="ghost" size="sm" onClick={() => setMobileDetailOpen(false)}>
                <ArrowLeft size={14} aria-hidden="true" />
                {t('Onaylara dön')}
              </Button>
            </div>
          )}
          {items.length > 0 && !detailVisible && (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-(--fg-2)">
              {t('Ayrıntıları görmek için listeden bir iş seçin.')}
            </div>
          )}
          <div
            key={team ? visibleExecutionId : undefined}
            className="min-h-0 flex-1 overflow-auto"
            hidden={items.length > 0 && !detailVisible}
          >
            {selected ? (
              <ApprovalDetail
                key={`${selected.approval.executionId}:${selected.approval.nodeId}`}
                item={selected}
                decisions={decisionEvents(state, selected.execution.id)}
                onDecide={handleDecision}
                onOpenRequest={openRequest}
              />
            ) : (
              <div className="flex h-full items-center justify-center">
                <EmptyState
                  icon={Inbox}
                  action={
                    <Button variant="secondary" size="sm" onClick={() => setView('requests')}>
                      {t('Talepleri görüntüle')}
                    </Button>
                  }
                >
                  {english ? 'No pending approvals. Open requests to check their progress.' : persona
                    ? `${roleLabel(persona.role)} rolünüz için onay bekleyen talep yok; talepleri görüntüleyerek süreç durumunu kontrol edin.`
                    : 'Onay bekleyen talep yok; talepleri görüntüleyerek süreç durumunu kontrol edin.'}
                </EmptyState>
              </div>
            )}
          </div>
        </div>
      </div>

      {toast && <Toast kind={toast.kind} message={toast.message} />}
    </div>
  )
}
