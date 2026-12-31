import { EnglishInput } from './EnglishInput'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronDown, Plus, Trash2, X } from 'lucide-react'
import { FormStudio } from './FormStudio'
import { AutomationEditor, ActionEditor } from './AutomationEditor'
import type { Automation } from '../../domain/automation'
import { SqlEditor } from './SqlEditor'
import {orderColumns} from '../../domain/grid'
import { renameDependencies } from '../../domain/fields'
import { formFieldsOf } from '../../domain/engine'
import { team, api, actions, workflowService } from '../../domain/client'
import type {
  ConfigurationIssue,
  ConfigureWorkflowNodeInput,
} from '../../domain/service'
import type {
  ConditionOperator,
  ConditionRule,
  FormField,
  FormFieldType,
  Role,
  Workflow,
  WorkflowNode,
} from '../../domain/types'
import { nodeDisplayLabel, nodeTypeLabel } from '../../lib/workflowNodes'
import { errorMessage } from '../../lib/errors'
import { roleLabel } from '../../lib/trLabels'
import { Button } from '../ui/Button'
import { inputClass, selectClass } from '../ui/controls'
import { NODE_TYPE_ICONS } from './nodeVisuals'

interface NodeConfigPanelProps {
  node: WorkflowNode
  workflow: Workflow
  roles: Role[]
  onClose: () => void
  onSaved: (message: string) => void
}

/** Configuration issue targets rendered inline next to their form-field control. */
const FORM_FIELD_ISSUE_TARGETS = [
  'form-field-key',
  'form-field-label',
  'form-field-type',
  'computed-rule',
] as const satisfies readonly ConfigurationIssue['target'][]
type FormFieldIssueTarget = (typeof FORM_FIELD_ISSUE_TARGETS)[number]

interface DraftFormField extends FormField {
  draftId: string
}

interface ConditionBranchDraft {
  edgeId: string
  label: string
}

type ComputedRule = NonNullable<FormField['computed']>

type PanelDraft =
  | { type: 'start' | 'end'; label: string }
  | { type:'automation'; label:string; config:Automation }
  | { type:'timer'; label:string; minutes:number }
  | { type:'notify'; label:string; message:string }
  | { type:'sql'; label:string; connection:string; statement:string; each?:string }
  | { type: 'form'; label: string; fields: DraftFormField[] }
  | {
      type: 'condition'
      label: string
      field: string
      operator: ConditionOperator
      value: string
      mode: 'all' | 'any'
      extra: ConditionRule[]
      branches: ConditionBranchDraft[]
    }
  | ({ type: 'approval'; label: string } & import('../../domain/types').ApprovalConfig)

const OPERATOR_OPTIONS: { value: ConditionOperator; label: string }[] = [
  { value: 'eq', label: '=' },
  { value: 'neq', label: '≠' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '≤' },
  { value: 'contains', label: 'içerir' },
]

const FIELD_TYPE_OPTIONS: { value: FormFieldType; label: string }[] = [
  { value: 'text', label: 'Metin' },
  { value: 'number', label: 'Sayı' },
  { value: 'textarea', label: 'Uzun metin' },
]

if (team) FIELD_TYPE_OPTIONS.push(
  {value:'date',label:'Tarih'}, {value:'time',label:'Saat'}, {value:'email',label:'E-posta'},
  {value:'radio',label:'Tekli seçim'}, {value:'url',label:'Web adresi'}, {value:'multi',label:'Çoklu seçim'}, {value:'lines',label:'Detay tablosu'}, {value:'grid',label:'Veri tablosu'},
  {value:'tel',label:'Telefon'}, {value:'checkbox',label:'Onay kutusu'},
  {value:'select',label:'Seçim listesi'}, {value:'lookup',label:'SQL listesi'},
)

function LookupSelect({value,select}:{value?:string;select:(id:string)=>void}) {
  const [list,setList] = useState<{id:string;name:string}[]>([])
  const [error,fail] = useState('')
  useEffect(()=>{ api('studio/sources').then(data=>setList(data.lookups)).catch(e=>fail(e.message)) },[])
  return <label className="mt-2 block text-xs text-(--fg-2)">Veri kaynağı
    <select aria-label="Veri kaynağı" className={inputClass()} value={value??''} onChange={e=>select(e.target.value)}>
      <option value="">Kaynak seçin</option>{list.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
    </select>{error || (!list.length && 'Veri kaynakları bölümünden bir liste tanımlayın.')}
  </label>
}

function newDraftId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
}

function copyComputedRule(rule: ComputedRule | undefined): ComputedRule | undefined {
  return rule && structuredClone(rule)
}

function conditionBranchDrafts(workflow: Workflow, nodeId: string): ConditionBranchDraft[] {
  return workflow.edges
    .filter((edge) => edge.sourceNodeId === nodeId)
    .map((edge) => ({ edgeId: edge.id, label: edge.label ?? '' }))
}

function copyField(field: FormField, index: number): DraftFormField {
  return {
    ...field,
    computed: copyComputedRule(field.computed),
    draftId: `field-${index}-${field.key}`,
  }
}

function createDraft(node: WorkflowNode, workflow: Workflow): PanelDraft {
  const label = nodeDisplayLabel(node)
  switch (node.type) {
    case 'form':
      return {
        type: 'form',
        label,
        fields: node.config.fields.map((field, index) => copyField(field, index)),
      }
    case 'condition':
      return {
        type: 'condition',
        label,
        field: node.config.rule.field,
        operator: node.config.rule.operator,
        value: String(node.config.rule.value),
        mode: node.config.group?.mode ?? 'all',
        extra: node.config.group?.rules ?? [],
        branches: conditionBranchDrafts(workflow, node.id),
      }
    case 'automation': return { type:'automation', label, config:node.config }
    case 'timer': return { type:'timer', label, ...node.config }
    case 'notify': return { type:'notify', label, ...node.config }
    case 'sql': return { type:'sql', label, ...node.config }
    case 'approval':
      return { type: 'approval', label, ...node.config }
    case 'start':
    case 'end':
      return { type: node.type, label }
  }
}

function draftComparisonKey(draft: PanelDraft): string {
  return JSON.stringify(draft)
}

function configurationFromDraft(
  draft: PanelDraft,
  workflowId: string,
  nodeId: string,
): ConfigureWorkflowNodeInput {
  const base = { workflowId, nodeId, label: draft.label }
  switch (draft.type) {
    case 'start':
    case 'end':
      return { ...base, type: draft.type }
    case 'form':
      return {
        ...base,
        type: 'form',
        fields: draft.fields.map((field) => ({
          key: field.key,
          label: field.label,
          labelEn:field.labelEn,helpEn:field.helpEn,placeholderEn:field.placeholderEn,
          type: field.type,
          required: field.required,
          widget:field.widget, tabletSpan:field.tabletSpan, phoneSpan:field.phoneSpan, framed:field.framed,
          mask:field.mask, dateFrom:field.dateFrom, span:field.span, newRow:field.newRow, help:field.help, placeholder:field.placeholder, requiredIf:field.requiredIf,
          viewRoles:field.viewRoles, editRoles:field.editRoles, events:field.events, tools:field.tools,
          grid:field.grid, tab:field.tab, fill:field.fill, requiredAbove:field.requiredAbove, section:field.section, half:field.half, money:field.money, visibleIf:field.visibleIf, reviewIf:field.reviewIf,
          lookupId: field.lookupId,
          choices: field.choices,
          computed: copyComputedRule(field.computed),
        })),
      }
    case 'condition':
      return {
        ...base,
        type: 'condition',
        rule: { field: draft.field, operator: draft.operator, value: draft.value },
        group: draft.extra.length ? { mode: draft.mode, rules: draft.extra } : undefined,
        branches: draft.branches.map((branch) => ({
          edgeId: branch.edgeId,
          label: branch.label,
        })),
      }
    case 'automation':
    case 'timer':
    case 'notify':
    case 'sql':
    case 'approval':
      return { ...base, ...draft }
  }
}

function Control({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-(--fg-2)">
        {label}
      </label>
      {children}
    </div>
  )
}

function SelectControl({
  id,
  value,
  onChange,
  invalid = false,
  describedBy,
  children,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  invalid?: boolean
  describedBy?: string
  children: ReactNode
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={selectClass(invalid)}
      >
        {children}
      </select>
      <ChevronDown
        size={12}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-(--fg-3)"
      />
    </div>
  )
}

function computedHint(field: DraftFormField, fields: DraftFormField[]): string {
  if (!field.computed) return ''
  if(field.computed.op==='formula')return 'Formül — '+field.computed.expression
  const sources = field.computed.operands.map((key) => {
    const source = fields.find((candidate) => candidate.key === key)
    return source?.label.trim() || source?.key || key
  })
  if (field.computed.op === 'sumLines') return 'Tablo toplamı — ' + sources[0]
  return `Hesaplama: ${sources.join(' × ')}`
}

function issueFor(
  issues: ConfigurationIssue[],
  target: ConfigurationIssue['target'],
  matches?: (issue: ConfigurationIssue) => boolean,
): ConfigurationIssue | undefined {
  return issues.find((issue) => issue.target === target && (!matches || matches(issue)))
}

function InlineIssue({
  id,
  issue,
  className = '',
}: {
  id: string
  issue: ConfigurationIssue | undefined
  className?: string
}) {
  if (!issue) return null
  return (
    <p id={id} className={`mt-1 text-xs leading-4 text-(--rejected) ${className}`}>
      {issue.message}
    </p>
  )
}

function branchPathLabel(workflow: Workflow, edgeId: string): string {
  const firstEdge = workflow.edges.find((edge) => edge.id === edgeId)
  if (!firstEdge) return 'Bağlantısız dal'
  const labels: string[] = []
  const seen = new Set<string>()
  let currentId = firstEdge.targetNodeId
  while (!seen.has(currentId) && labels.length < 4) {
    seen.add(currentId)
    const current = workflow.nodes.find((node) => node.id === currentId)
    if (!current) break
    labels.push(nodeDisplayLabel(current))
    if (current.type === 'end') break
    const next = workflow.edges.find((edge) => edge.sourceNodeId === currentId)
    if (!next) break
    currentId = next.targetNodeId
  }
  return labels.join(' → ') || 'Bağlantısız dal'
}

/** Contextual node configuration editor; writes atomically through the service seam. */
export function NodeConfigPanel({
  node,
  workflow,
  roles,
  onClose,
  onSaved,
}: NodeConfigPanelProps) {
  const idPrefix = useId()
  const Icon = NODE_TYPE_ICONS[node.type]
  const [resetId,resetEditor]=useState(0)
  const [studio, expand] = useState(false)
  const [draft, setDraft] = useState<PanelDraft>(() => createDraft(node, workflow))
  const [baseline, setBaseline] = useState<PanelDraft>(() => createDraft(node, workflow))
  const [error, setError] = useState<string | null>(null)
  const panelRef = useRef<HTMLElement>(null)

  // Focus the non-interactive panel container rather than a control: moving
  // focus onto a button mid-keypress would let the same Enter keypress fire
  // that button's click and instantly close the panel again.
  useEffect(() => {
    panelRef.current?.focus()
  }, [node.id])

  // Focus restoration depends on React Flow's `.react-flow__node[data-id]`
  // wrapper class — library-internal but stable across v13, and the only
  // keyboard-focusable canvas anchor. If the class is ever renamed this
  // silently no-ops, so verify-designer.mjs asserts the behavior end-to-end.
  function restoreFocusToNode() {
    window.setTimeout(() => {
      document
        .querySelector<HTMLElement>(`.react-flow__node[data-id="${node.id}"]`)
        ?.focus()
    }, 0)
  }

  function closePanel() {
    onClose()
    restoreFocusToNode()
  }

  const canonicalBaseline =
    baseline.type === 'condition'
      ? {
          ...baseline,
          branches: conditionBranchDrafts(workflow, node.id),
        }
      : baseline
  const dirty = draftComparisonKey(draft) !== draftComparisonKey(canonicalBaseline)
  const formFields = useMemo(() => {
    const byKey = new Map<string, FormField>()
    for (const field of formFieldsOf(workflow)) {
      if (!byKey.has(field.key)) byKey.set(field.key, field)
    }
    return [...byKey.values()]
  }, [workflow])
  const approvalRoles = useMemo(() => {
    const approverRoles = roles.filter((role) => role.name !== 'Requester')
    if (draft.type === 'approval' && !approverRoles.some((role) => role.name === draft.role)) {
      return [...approverRoles, { id: 'current-role', name: draft.role }]
    }
    return approverRoles
  }, [draft, roles])
  const validationIssues = workflowService.validateWorkflowNodeConfiguration(
    configurationFromDraft(draft, workflow.id, node.id),
  )
  function formFieldIssue(
    fieldIndex: number,
    target: FormFieldIssueTarget,
  ): ConfigurationIssue | undefined {
    return issueFor(validationIssues, target, (issue) => issue.index === fieldIndex)
  }

  function branchIssue(edgeId: string): ConfigurationIssue | undefined {
    return issueFor(validationIssues, 'condition-branch', (issue) => issue.edgeId === edgeId)
  }

  function isInlineIssue(issue: ConfigurationIssue): boolean {
    if (
      issue.target === 'label' ||
      issue.target === 'approval-role' ||
      issue.target === 'condition-field' ||
      issue.target === 'condition-operator' ||
      issue.target === 'condition-value'
    ) {
      return true
    }
    if ((FORM_FIELD_ISSUE_TARGETS as readonly string[]).includes(issue.target)) {
      return (
        draft.type === 'form' &&
        issue.index !== undefined &&
        issue.index >= 0 &&
        issue.index < draft.fields.length
      )
    }
    return (
      issue.target === 'condition-branch' &&
      draft.type === 'condition' &&
      issue.edgeId !== undefined &&
      draft.branches.some((branch) => branch.edgeId === issue.edgeId)
    )
  }

  const generalValidationIssues = validationIssues.filter((issue) => !isInlineIssue(issue))
  const labelIssue = issueFor(validationIssues, 'label')
  const approvalRoleIssue = issueFor(validationIssues, 'approval-role')
  const conditionFieldIssue = issueFor(validationIssues, 'condition-field')
  const conditionOperatorIssue = issueFor(validationIssues, 'condition-operator')
  const conditionValueIssue = issueFor(validationIssues, 'condition-value')

  function updateLabel(label: string) {
    setDraft((current) => ({ ...current, label }))
    setError(null)
  }

  function updateFormField(draftId: string, patch: Partial<DraftFormField>) {
    setDraft((current) =>
      current.type !== 'form'
        ? current
        : {
            ...current,
            fields: current.fields.map((field) =>
              field.draftId === draftId ? { ...field, ...patch } : field,
            ),
          },
    )
    setError(null)
  }

  function updateFormFieldKey(draftId: string, key: string) {
    setDraft((current) => {
      if (current.type !== 'form') return current
      const edited = current.fields.find((field) => field.draftId === draftId)
      if (!edited || edited.key === key) return current
      const previousKey = edited.key
      return {
        ...current,
        fields: current.fields.map((field) => {
          const renamed =
            field.draftId === draftId ? { ...field, key } : field
          return renameDependencies(renamed, previousKey, key)
        }),
      }
    })
    setError(null)
  }

  function addFormField() {
    setDraft((current) => {
      if (current.type !== 'form') return current
      let index = current.fields.length + 1
      while (current.fields.some((field) => field.key === `alan${index}`)) index += 1
      return {
        ...current,
        fields: [
          ...current.fields,
          {
            draftId: newDraftId(),
            key: `alan${index}`,
            label: `Alan ${index}`,
            type: 'text',
            required: false,
          },
        ],
      }
    })
    setError(null)
  }

  function removeFormField(draftId: string) {
    setDraft((current) =>
      current.type !== 'form'
        ? current
        : { ...current, fields: current.fields.filter((field) => field.draftId !== draftId) },
    )
    setError(null)
  }

  function updateCondition(
    patch: Partial<Pick<Extract<PanelDraft, { type: 'condition' }>, 'field' | 'operator' | 'value' | 'mode' | 'extra'>>,
  ) {
    setDraft((current) =>
      current.type === 'condition' ? { ...current, ...patch } : current,
    )
    setError(null)
  }

  function updateBranch(edgeId: string, label: string) {
    setDraft((current) =>
      current.type !== 'condition'
        ? current
        : {
            ...current,
            branches: current.branches.map((branch) =>
              branch.edgeId === edgeId ? { ...branch, label } : branch,
            ),
          },
    )
    setError(null)
  }

  function resetDraft() {
    resetEditor(id=>id+1)
    setDraft(canonicalBaseline)
    setError(null)
  }

  async function applyDraft(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (validationIssues.length > 0) {
      setError('Doğrulama sorunları düzeltilmeden yapılandırma uygulanamaz.')
      return
    }
    try {
      await actions.configureWorkflowNode(configurationFromDraft(draft, workflow.id, node.id))
      const refreshedWorkflow = workflowService
        .getState()
        .workflows.find((candidate) => candidate.id === workflow.id)
      const refreshedNode = refreshedWorkflow?.nodes.find((candidate) => candidate.id === node.id)
      if (refreshedWorkflow && refreshedNode) {
        const nextDraft = createDraft(refreshedNode, refreshedWorkflow)
        setDraft(nextDraft)
        setBaseline(nextDraft)
      }
      onSaved('Düğüm yapılandırması kaydedildi.')
    } catch (cause) {
      setError(errorMessage(cause, 'Yapılandırma kaydedilemedi.'))
    }
  }

  async function deleteNode() {
    setError(null)
    try {
      await actions.removeWorkflowNode({ workflowId: workflow.id, nodeId: node.id })
      onSaved(`${nodeDisplayLabel(node)} düğümü silindi.`)
      // The panel unmounts with the deleted node; keep keyboard users oriented
      // by moving focus back onto the canvas instead of dropping it to <body>.
      window.setTimeout(() => {
        document.querySelector<HTMLElement>('.react-flow__node')?.focus()
      }, 0)
    } catch (cause) {
      setError(errorMessage(cause, 'Düğüm silinemedi.'))
    }
  }

  const nameInputId = `${idPrefix}-node-name`

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      data-dirty={dirty || undefined}
      aria-label="Düğüm yapılandırması"
      className={studio || draft.type==='sql'?'workflow-node-inspector absolute inset-0 z-40 flex flex-col bg-(--bg-sidebar)':"workflow-node-inspector panel-enter absolute inset-y-0 right-0 z-40 flex w-[320px] flex-col border-l border-(--border) bg-(--bg-sidebar) shadow-float max-[1279px]:w-[300px]"}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          if (studio) expand(false)
          else closePanel()
          return
        }
        const target = event.target
        if (
          target instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
        ) {
          event.stopPropagation()
          return
        }
        // The panel is outside React Flow's pane, so canvas key bindings never
        // see key presses that originate here. Keep the canvas Delete/Backspace
        // shortcut alive by routing it to the same service-backed deletion the
        // panel's own delete button uses.
        if (studio || draft.type==='sql') return
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault()
          event.stopPropagation()
          deleteNode()
        }
      }}
    >
      <div className="flex flex-none items-center gap-2.5 border-b border-(--border) px-4 py-3.5">
        <span
          className={`workflow-node-chip workflow-node-accent-${node.type}`}
          aria-hidden="true"
        >
          <Icon size={12} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm leading-5 font-semibold text-(--fg-1)">
            {nodeDisplayLabel(node)}
          </h2>
          <p className="text-[11px] leading-3.5 font-medium text-(--fg-2)">
            {nodeTypeLabel(node)}
          </p>
        </div>
        {team && draft.type==='form' && <Button size="sm" onClick={()=>expand(!studio)}>{studio?'Daralt':'Form tasarla'}</Button>}
        <button
          type="button"
          aria-label="Yapılandırma panelini kapat"
          onClick={closePanel}
          className="flex size-8 items-center justify-center rounded-md text-(--fg-3) hover:bg-(--surface) hover:text-(--fg-1)"
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <form className="flex min-h-0 flex-1 flex-col" onSubmit={applyDraft}>
        <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
          <div className="space-y-4">
            <Control label="Düğüm adı" htmlFor={nameInputId}>
              <input
                id={nameInputId}
                value={draft.label}
                onChange={(event) => updateLabel(event.target.value)}
                aria-invalid={Boolean(labelIssue) || undefined}
                aria-describedby={labelIssue ? `${nameInputId}-error` : undefined}
                className={inputClass(Boolean(labelIssue))}
              />
              <InlineIssue id={`${nameInputId}-error`} issue={labelIssue} />
            </Control>

            {studio && draft.type==='form' && <FormStudio roles={roles} fields={draft.fields} update={fields=>setDraft({...draft,fields})}/>}
            {studio && validationIssues.map((issue,i)=><p role="alert" key={i} className="text-xs text-(--rejected)">{issue.message}</p>)}
            {!studio && draft.type === 'form' && (
              <section aria-labelledby={`${idPrefix}-form-fields`}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h3 id={`${idPrefix}-form-fields`} className="text-xs font-medium text-(--fg-2)">
                    Form alanları
                  </h3>
                  <span className="text-[11px] text-(--fg-3)">{draft.fields.length} alan</span>
                </div>
                <div className="space-y-2">
                  {draft.fields.length === 0 && (
                    <div className="rounded-lg border border-dashed border-(--border) px-3 py-4 text-center text-xs text-(--fg-2)">
                      Henüz form alanı yok; ilk alanı ekleyin.
                    </div>
                  )}
                  {draft.fields.map((field, fieldIndex) => {
                    const keyId = `${idPrefix}-${field.draftId}-key`
                    const labelId = `${idPrefix}-${field.draftId}-label`
                    const typeId = `${idPrefix}-${field.draftId}-type`
                    const requiredId = `${idPrefix}-${field.draftId}-required`
                    const keyIssue = formFieldIssue(fieldIndex, 'form-field-key')
                    const fieldLabelIssue = formFieldIssue(fieldIndex, 'form-field-label')
                    const typeIssue = formFieldIssue(fieldIndex, 'form-field-type')
                    const computedIssue = formFieldIssue(fieldIndex, 'computed-rule')
                    const keyInvalid = Boolean(keyIssue)
                    return (
                      <div
                        key={field.draftId}
                        className="rounded-lg border border-(--border) bg-(--surface) p-2.5"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <Control label="Anahtar" htmlFor={keyId}>
                            <input
                              id={keyId}
                              value={field.key}
                              onChange={(event) =>
                                updateFormFieldKey(field.draftId, event.target.value)
                              }
                              aria-invalid={keyInvalid || undefined}
                              aria-describedby={keyIssue ? `${keyId}-error` : undefined}
                              className={inputClass(keyInvalid)}
                            />
                          </Control>
                          <Control label="Etiket" htmlFor={labelId}>
                            <input
                              id={labelId}
                              value={field.label}
                              onChange={(event) =>
                                updateFormField(field.draftId, { label: event.target.value })
                              }
                              aria-invalid={Boolean(fieldLabelIssue) || undefined}
                              aria-describedby={
                                fieldLabelIssue ? `${labelId}-error` : undefined
                              }
                              className={inputClass(Boolean(fieldLabelIssue))}
                            />
                          </Control>
                          <InlineIssue
                            id={`${keyId}-error`}
                            issue={keyIssue}
                            className="col-span-2"
                          />
                          <InlineIssue
                            id={`${labelId}-error`}
                            issue={fieldLabelIssue}
                            className="col-span-2"
                          />
                        </div>
                        <div className="mt-2 grid grid-cols-[1fr_auto_auto] items-end gap-2">
                          <Control label="Tip" htmlFor={typeId}>
                            <SelectControl
                              id={typeId}
                              value={field.type}
                              onChange={(value) =>
                                updateFormField(field.draftId, {
                                  type: value as FormFieldType, widget:undefined, dateFrom:undefined, mask:undefined, grid:value==='grid'?orderColumns():undefined,lookupId:undefined, choices:undefined, computed:undefined, fill:undefined, reviewIf:undefined, visibleIf:undefined, requiredIf:undefined, requiredAbove:undefined,
                                })
                              }
                              invalid={Boolean(typeIssue)}
                              describedBy={typeIssue ? `${typeId}-error` : undefined}
                            >
                              {FIELD_TYPE_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </SelectControl>
                          </Control>
                          <label
                            htmlFor={requiredId}
                            className="flex h-[34px] items-center gap-1.5 text-xs whitespace-nowrap text-(--fg-2)"
                          >
                            <input
                              id={requiredId}
                              type="checkbox"
                              checked={field.required}
                              onChange={(event) =>
                                updateFormField(field.draftId, {
                                  required: event.target.checked, requiredAbove: undefined, requiredIf: undefined,
                                })
                              }
                              className="size-3.5 accent-(--accent)"
                            />
                            Zorunlu
                          </label>
                          <button
                            type="button"
                            aria-label={`${field.label} alanını sil`}
                            onClick={() => removeFormField(field.draftId)}
                            className="flex h-[34px] w-8 items-center justify-center rounded-md text-(--fg-3) hover:bg-[color-mix(in_srgb,var(--rejected)_10%,transparent)] hover:text-(--rejected)"
                          >
                            <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                          </button>
                          <InlineIssue
                            id={`${typeId}-error`}
                            issue={typeIssue}
                            className="col-span-3"
                          />
                        </div>
                        {(field.type==='select'||field.type==='radio'||field.type==='multi') && <label className="block text-xs text-(--fg-2)">Seçenekler (her satıra bir tane)
                          <textarea className={inputClass()+' min-h-20'} value={field.choices?.join('\n')??''} onChange={e=>updateFormField(field.draftId,{choices:e.target.value.split('\n')})}/>
                        </label>}
                        {field.type==='grid' && <p className="mt-2 text-xs text-(--fg-2)">Sütunları düzenlemek için Form tasarla düğmesini kullanın.</p>}
                        {field.type==='lookup' && <LookupSelect value={field.lookupId} select={lookupId=>updateFormField(field.draftId,{lookupId})}/>}
                        {team && draft.fields.length>1 && <div className="mt-2 flex gap-1">{[-1,1].map(d=>
                          <Button variant="ghost" size="sm" key={d} disabled={!draft.fields[fieldIndex+d]} onClick={()=>{
                            const reordered = [...draft.fields]
                            reordered.splice(fieldIndex+d,0,...reordered.splice(fieldIndex,1))
                            setDraft({...draft,fields:reordered})
                          }}>{d===1?'Aşağı':'Yukarı'}</Button>)}</div>}
                        {field.computed && (
                          <p className="mt-2 text-[11px] leading-3.5 text-(--fg-2)">
                            {computedHint(field, draft.fields)}
                          </p>
                        )}
                        <InlineIssue id={`${keyId}-computed-error`} issue={computedIssue} />
                      </div>
                    )
                  })}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={addFormField}
                >
                  <Plus size={14} aria-hidden="true" />
                  Alan ekle
                </Button>
              </section>
            )}

            {draft.type === 'condition' && (
              <>
                <section aria-labelledby={`${idPrefix}-condition-rule`} className="space-y-3">
                  <h3 id={`${idPrefix}-condition-rule`} className="text-xs font-medium text-(--fg-2)">
                    Koşul kuralı
                  </h3>
                  <Control label="Karşılaştırma alanı" htmlFor={`${idPrefix}-condition-field`}>
                    <SelectControl
                      id={`${idPrefix}-condition-field`}
                      value={draft.field}
                      onChange={(value) => updateCondition({ field: value })}
                      invalid={Boolean(conditionFieldIssue)}
                      describedBy={
                        conditionFieldIssue ? `${idPrefix}-condition-field-error` : undefined
                      }
                    >
                      {formFields.map((field) => (
                        <option key={field.key} value={field.key}>
                          {field.label} ({field.key})
                        </option>
                      ))}
                      {!formFields.some((field) => field.key === draft.field) && (
                        <option value={draft.field}>{draft.field}</option>
                      )}
                    </SelectControl>
                    <InlineIssue
                      id={`${idPrefix}-condition-field-error`}
                      issue={conditionFieldIssue}
                    />
                  </Control>
                  <div className="grid grid-cols-2 gap-2">
                    <Control label="Operatör" htmlFor={`${idPrefix}-condition-operator`}>
                      <SelectControl
                        id={`${idPrefix}-condition-operator`}
                        value={draft.operator}
                        onChange={(value) =>
                          updateCondition({ operator: value as ConditionOperator })
                        }
                        invalid={Boolean(conditionOperatorIssue)}
                        describedBy={
                          conditionOperatorIssue
                            ? `${idPrefix}-condition-operator-error`
                            : undefined
                        }
                      >
                        {OPERATOR_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </SelectControl>
                    </Control>
                    <Control label="Değer" htmlFor={`${idPrefix}-condition-value`}>
                      <input
                        id={`${idPrefix}-condition-value`}
                        value={draft.value}
                        onChange={(event) => updateCondition({ value: event.target.value })}
                        aria-invalid={Boolean(conditionValueIssue) || undefined}
                        aria-describedby={
                          conditionValueIssue ? `${idPrefix}-condition-value-error` : undefined
                        }
                        className={inputClass(Boolean(conditionValueIssue))}
                      />
                    </Control>
                    <InlineIssue
                      id={`${idPrefix}-condition-operator-error`}
                      issue={conditionOperatorIssue}
                      className="col-span-2"
                    />
                    <InlineIssue
                      id={`${idPrefix}-condition-value-error`}
                      issue={conditionValueIssue}
                      className="col-span-2"
                    />
                  </div>
                  {draft.extra.length > 0 && (
                    <label className="grid gap-1 text-xs text-(--fg-2)">
                      Kuralları birleştir
                      <select className={inputClass()} value={draft.mode}
                        onChange={e => updateCondition({ mode: e.target.value === 'any' ? 'any' : 'all' })}>
                        <option value="all">Tüm kurallar sağlanırsa (VE)</option>
                        <option value="any">En az biri sağlanırsa (VEYA)</option>
                      </select>
                    </label>
                  )}
                  {draft.extra.map((rule, index) => {
                    const number = index + 2
                    function change(patch: Partial<ConditionRule>) {
                      if (draft.type !== 'condition') return
                      updateCondition({ extra: draft.extra.map((item, i) => i === index ? { ...item, ...patch } : item) })
                    }
                    return (
                      <div key={index} className="space-y-2 rounded-md border border-(--border) bg-(--bg) p-2">
                        <div className="flex items-center justify-between text-xs text-(--fg-2)">
                          <span>{number}. kural</span>
                          <Button size="sm" variant="ghost" aria-label={number + '. kuralı sil'}
                            onClick={() => updateCondition({ extra: draft.extra.filter((_, i) => index !== i) })}>
                            <Trash2 size={14} />
                          </Button>
                        </div>
                        <select className={inputClass()} value={rule.field} aria-label={number + '. alan'}
                          onChange={e => change({ field: e.target.value })}>
                          {!formFields.some(f => f.key === rule.field) && <option value={rule.field}>{rule.field || 'Alan seçin'}</option>}
                          {formFields.map(f => <option key={f.key} value={f.key}>{f.label} ({f.key})</option>)}
                        </select>
                        <div className="grid grid-cols-2 gap-2">
                          <select className={inputClass()} value={rule.operator} aria-label={number + '. operatör'}
                            onChange={e => change({ operator: e.target.value as ConditionOperator })}>
                            {OPERATOR_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                          <input className={inputClass()} aria-label={number + '. değer'} placeholder="Değer"
                            value={rule.value} onChange={e => change({ value: e.target.value })} />
                        </div>
                      </div>
                    )
                  })}
                  <Button size="sm" disabled={draft.extra.length >= 9 || !formFields.length}
                    onClick={() => updateCondition({ extra: [
                      ...draft.extra, { field: formFields[0].key, operator: 'eq', value: '' },
                    ] })}>
                    <Plus size={14} /> Kural ekle
                  </Button>
                </section>

                <section aria-labelledby={`${idPrefix}-condition-branches`}>
                  <h3 id={`${idPrefix}-condition-branches`} className="text-xs font-medium text-(--fg-2)">
                    Dallar
                  </h3>
                  {draft.branches.length === 0 ? (
                    <p className="mt-1.5 text-xs leading-5 text-(--fg-2)">
                      Bu koşuldan çıkan bağlantı henüz yok.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {draft.branches.map((branch) => {
                        const pathLabel = branchPathLabel(workflow, branch.edgeId)
                        const issue = branchIssue(branch.edgeId)
                        return (
                          <div key={branch.edgeId}>
                            <div className="flex items-center gap-2">
                              <span
                                title={pathLabel}
                                className="min-w-0 flex-1 truncate text-xs text-(--fg-2)"
                              >
                                {pathLabel}
                              </span>
                              <input
                                aria-label={`${pathLabel} dalı`}
                                value={branch.label}
                                onChange={(event) => updateBranch(branch.edgeId, event.target.value)}
                                aria-invalid={Boolean(issue) || undefined}
                                aria-describedby={
                                  issue ? `${idPrefix}-branch-${branch.edgeId}-error` : undefined
                                }
                                className={`${inputClass(Boolean(issue))} w-30 max-w-30 flex-none`}
                              />
                            </div>
                            <InlineIssue
                              id={`${idPrefix}-branch-${branch.edgeId}-error`}
                              issue={issue}
                            />
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] leading-3.5 text-(--fg-2)">
                    otherwise etiketi eşleşmeyen durumlar için varsayılan daldır.
                  </p>
                </section>
              </>
            )}

            {draft.type==='automation' && <AutomationEditor workflow={workflow} nodeId={node.id}
              config={draft.config} change={config=>setDraft({...draft,config})}/>}
            {draft.type==='timer' && <>
              <label className="grid gap-2 text-xs text-(--fg-2)">Bekleme süresi (dakika)
                <input className={inputClass()} type="number" min={1} max={525600}
                  value={draft.minutes || ''} onChange={e=>setDraft({...draft,minutes:Number(e.target.value)})}/>
              </label>
              <p className="text-xs text-(--fg-2)">Süre bu adıma gelindiğinde başlar. Sunucu süre dolduğunda akışı otomatik ilerletir.</p>
            </>}
            {draft.type==='notify' && <>
              <label className="grid gap-2 text-xs text-(--fg-2)">Bildirim metni
                <textarea className={inputClass()+' h-28 resize-y py-2'} maxLength={500} rows={4}
                  value={draft.message} onChange={e=>setDraft({...draft,message:e.target.value})}/>
              </label>
              <p className="text-xs text-(--fg-2)">Başvuranın iş merkezine gönderilir. Talep geçmişinde de görünür.</p>
            </>}
            {draft.type==='sql' && <SqlEditor key={resetId} draft={draft} update={setDraft} workflow={workflow}/>}
            {draft.type === 'approval' && (
              <><Control label="Onay rolü" htmlFor={`${idPrefix}-approval-role`}>
                <SelectControl
                  id={`${idPrefix}-approval-role`}
                  value={draft.role}
                  onChange={(value) => {
                    setDraft((current) =>
                      current.type === 'approval' ? { ...current, role: value, quorum:undefined, parallel:current.parallel?.filter(r=>r!==value) } : current,
                    )
                    setError(null)
                  }}
                  invalid={Boolean(approvalRoleIssue)}
                  describedBy={
                    approvalRoleIssue ? `${idPrefix}-approval-role-error` : undefined
                  }
                >
                  {approvalRoles.map((role) => (
                    <option key={role.id} value={role.name}>
                      {roleLabel(role.name)}
                    </option>
                  ))}
                </SelectControl>
                <InlineIssue id={`${idPrefix}-approval-role-error`} issue={approvalRoleIssue} />
              </Control>
              {team && <div className="grid gap-3 text-xs text-(--fg-2)">
                <label>Kabul düğmesi<input maxLength={48} className={inputClass()} placeholder="Onayla" value={draft.approveLabel??''} onChange={e=>setDraft({...draft,approveLabel:e.target.value})}/></label>
                <label>Ret düğmesi<input maxLength={48} className={inputClass()} placeholder="Reddet" value={draft.rejectLabel??''} onChange={e=>setDraft({...draft,rejectLabel:e.target.value})}/></label>
                <label>İade düğmesi (isteğe bağlı)<input maxLength={48} className={inputClass()} placeholder="Düzeltmeye gönder" value={draft.returnLabel??''} onChange={e=>setDraft({...draft,returnLabel:e.target.value})}/></label>
                <details className="space-y-2">
                  <summary className="cursor-pointer">İngilizce karar adları</summary>
                  <EnglishInput label="İngilizce kabul" fallback={draft.approveLabel||'Approve'} value={draft.approveEn} change={approveEn=>setDraft({...draft,approveEn})}/>
                  <EnglishInput label="İngilizce ret" fallback={draft.rejectLabel||'Reject'} value={draft.rejectEn} change={rejectEn=>setDraft({...draft,rejectEn})}/>
                  {draft.returnLabel?.trim()&&<EnglishInput label="İngilizce iade" fallback={draft.returnLabel} value={draft.returnEn} change={returnEn=>setDraft({...draft,returnEn})}/>}
                </details>
                <p>Ret ve iade gerekçesi zorunludur.</p>
                {!draft.parallel?.length && <ActionEditor fields={formFieldsOf(workflow)}
                  actions={draft.actions??[]} change={actions=>setDraft({...draft,actions})}/>}
                <label>İşlem süresi (saat)<input type="number" min={1} max={8760} className={inputClass()} placeholder="24" value={draft.deadline??''} onChange={e=>setDraft({...draft,deadline:e.target.value ? Number(e.target.value):undefined})}/></label>
                <label>Kaç dakika önce hatırlatılsın?
                  <input type="number" className={inputClass()} min={0} max={(draft.deadline??24)*60-1}
                    placeholder={String(Math.min(60,(draft.deadline??24)*30))} value={draft.reminder??''}
                    onChange={e=>setDraft({...draft,reminder:e.target.value ? Number(e.target.value):undefined})}/>
                </label>
                <p className="text-[11px] text-(--fg-2)">0 girerseniz erken hatırlatma kapanır. Gecikmeler yine bildirilir.</p>
                <label><input type="checkbox" checked={!!draft.supervisor} disabled={!!draft.parallel?.length || !!draft.routing} onChange={e=>setDraft({...draft,supervisor:e.target.checked})}/> Başvuranın amirine öncelik ver</label>
                <label className="grid gap-1">Otomatik atama
                  <select aria-label="Otomatik atama" className={inputClass()} value={draft.routing ?? ''}
                    disabled={!!draft.supervisor || !!draft.parallel?.length}
                    onChange={e=>setDraft({...draft,routing:e.target.value === 'department' ? 'department' : e.target.value === 'branch' ? 'branch' : undefined})}>
                    <option value="">Rol havuzu</option>
                    <option value="department">Aynı departman</option>
                    <option value="branch">Aynı şube</option>
                  </select>
                </label>
                {draft.routing && <p>En az kişisel işi olan uygun kullanıcıya atanır. Eşleşme yoksa rol havuzuna düşer.</p>}
                <fieldset className="grid gap-2"><legend>Paralel onay rolleri</legend>
                  {approvalRoles.filter(r=>r.name!==draft.role).map(r=><label key={r.id}>
                    <input type="checkbox" disabled={draft.supervisor || !!draft.routing || !!draft.editable?.length || !!draft.actions?.length} checked={!!draft.parallel?.includes(r.name)} onChange={e=>setDraft({...draft,quorum:undefined,parallel:e.target.checked?[...draft.parallel??[],r.name]:draft.parallel?.filter(v=>v!==r.name)})}/> {roleLabel(r.name)}
                  </label>)}
                  {!!draft.parallel?.length && <select className={inputClass()} aria-label="Onay kuralı" value={draft.firstResponse?'one':draft.quorum ?? 'all'}
                    onChange={e=>setDraft({...draft,firstResponse:e.target.value==='one',quorum:Number(e.target.value)||undefined})}>
                    <option value="all">Her rol ayrı onaylasın</option><option value="one">İlk karar yeterli</option>
                    {Array.from({length:draft.parallel.length-1},(_,i)=>
                      <option key={i} value={i+2}>{draft.parallel!.length+1} rolden {i+2} onay yeterli</option>)}
                  </select>}
                </fieldset>
                <fieldset className="space-y-2"><legend>Bu adımda düzenlenebilen alanlar</legend>
                  {formFieldsOf(workflow).filter(f=>!f.computed && !f.fill && f.type!=='lookup').map(f=><label className="block" key={f.key}>
                    <input type="checkbox" disabled={!!draft.parallel?.length} checked={draft.editable?.includes(f.key)??false} onChange={e=>setDraft({...draft, editable:e.target.checked?[...draft.editable??[],f.key]:draft.editable?.filter(k=>k!==f.key)})}/> {f.label}
                  </label>)}
                </fieldset>
              </div>}</>
            )}
          </div>
        </div>

        <div className="flex-none border-t border-(--border) px-4 py-2">
          {validationIssues.length > 0 ? (
            <div role="alert" className="space-y-1">
              <p className="text-xs leading-4 font-medium text-(--rejected)">
                {validationIssues.length} doğrulama sorunu var; düzeltmeden uygulayamazsınız.
              </p>
              {generalValidationIssues.map((issue, index) => (
                <p key={`${issue.target}-${issue.edgeId ?? issue.index ?? index}`} className="text-xs leading-4 text-(--rejected)">
                  {issue.message}
                </p>
              ))}
            </div>
          ) : error ? (
            <p className="text-xs leading-4 text-(--rejected)">{error}</p>
          ) : dirty ? (
            <p className="text-xs leading-4 text-(--fg-2)">Kaydedilmemiş değişiklik var.</p>
          ) : (
            <p className="text-xs leading-4 text-(--fg-2)">
              Değişiklikler uygulandığında tuvale yansır.
            </p>
          )}
        </div>

        <div className="flex flex-none items-center gap-2 border-t border-(--border) px-4 py-3">
          <Button variant="danger" size="sm" className={studio || draft.type==='sql'?"mr-auto":"flex-1"} onClick={deleteNode}>
            <Trash2 size={14} aria-hidden="true" />
            Düğümü sil
          </Button>
          <Button variant="ghost" size="sm" onClick={resetDraft} disabled={!dirty}>
            Vazgeç
          </Button>
          <Button
            variant="primary"
            size="sm"
            className={studio || draft.type==='sql'?"px-5":"flex-1"}
            type="submit"
            disabled={!dirty || validationIssues.length > 0 || (draft.type==='sql' && (!draft.connection || !draft.statement.trim()))}
          >
            Uygula
          </Button>
        </div>
      </form>
    </aside>
  )
}
