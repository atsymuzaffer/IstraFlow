import { automationLabels, exceptions, exceptionKeys } from '../domain/automation'
import { formFieldsOf, toNumber } from '../domain/engine'
import type { ConditionNode, Edge, Workflow, WorkflowNode } from '../domain/types'
import { formatNumericValue, isMonetaryFieldKey } from './formFields'
import { t } from './i18n'
import { roleLabel } from './trLabels'

const NODE_TYPE_LABELS: Record<WorkflowNode['type'], string> = {
  automation:'Süreç işlemi', timer: 'Zamanlayıcı', notify: 'Bildirim',
  sql: 'SQL değiştirici', start: t('Başlangıç düğümü'),
  form: t('Form düğümü'),
  condition: t('Koşul düğümü'),
  approval: t('Onay düğümü'),
  end: t('Bitiş düğümü'),
}

const NODE_TYPE_SHORT_LABELS: Record<WorkflowNode['type'], string> = {
  automation:'Süreç işlemi', timer: 'Zamanlayıcı', notify: 'Bildirim',
  sql: 'SQL', start: t('Başlangıç'),
  form: 'Form',
  condition: t('Koşul'),
  approval: t('Onay'),
  end: t('Bitiş'),
}

const OPERATOR_SYMBOLS: Record<ConditionNode['config']['rule']['operator'], string> = {
  eq: '=',
  neq: '≠',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  contains: t('içerir'),
}

export function nodeTypeLabel(node: WorkflowNode | undefined): string {
  return node ? NODE_TYPE_LABELS[node.type] : 'Bilinmeyen düğüm'
}

/** Short canvas type label used inside node cards. */
export function nodeTypeShortLabel(node: Pick<WorkflowNode, 'type'>): string {
  return NODE_TYPE_SHORT_LABELS[node.type]
}

/** User-facing node title with the type label as fallback for unlabeled nodes. */
export function nodeDisplayLabel(node: WorkflowNode | undefined): string {
  return node?.label ?? nodeTypeLabel(node)
}

export function approvalRoleOf(node: WorkflowNode | undefined): string | null {
  return node?.type === 'approval' ? node.config.role : null
}

function fieldLabel(workflow: Workflow | undefined, key: string): string {
  return (
    (workflow ? formFieldsOf(workflow).find((field) => field.key === key)?.label : undefined) ??
    key
  )
}

function conditionValueText(rule: ConditionNode['config']['rule']): string {
  const numeric = toNumber(rule.value)
  if (numeric === null) return String(rule.value)
  if (isMonetaryFieldKey(rule.field)) {
    return `${formatNumericValue(numeric)} ₺`
  }
  return formatNumericValue(numeric)
}

/** One-line condition summary shown on canvas nodes, e.g. `Toplam ≥ 10.000 ₺`. */
export function conditionRuleSummary(
  node: ConditionNode,
  workflow?: Workflow,
): string {
  if (node.config.group) {
    const { mode, rules } = node.config.group
    return (rules.length + 1) + ' kural · ' + (mode === 'all' ? 'Tümü' : 'En az biri')
  }
  const rule = node.config.rule
  return `${fieldLabel(workflow, rule.field)} ${OPERATOR_SYMBOLS[rule.operator]} ${conditionValueText(rule)}`
}

/** One-line configuration summary shown inside canvas nodes. */
export function nodeConfigSummary(node: WorkflowNode, workflow?: Workflow): string {
  switch (node.type) {
    case 'automation':return node.config.kind==='fork'?node.config.branches.length+' bağlı iş':automationLabels[node.config.kind]
    case 'timer': return node.config.minutes+' dakika bekle'
    case 'notify': return 'Başvurana bildir'
    case 'sql': return node.config.connection || 'Bağlantı seçin'
    case 'form': {
      const total = node.config.fields.length
      const required = node.config.fields.filter((field) => field.required).length
      if (total === 0) return 'Henüz alan yok'
      return `${total} alan, ${required} zorunlu`
    }
    case 'condition':
      return conditionRuleSummary(node, workflow)
    case 'approval':
      return `${roleLabel(node.config.role)} rolü`
    case 'start':
    case 'end':
      return ''
  }
}

/**
 * Turkish semantic label for a Condition outgoing branch. Edge.label remains
 * the machine branch key (`match`/`otherwise`/custom); this is display-only.
 */
export function conditionBranchLabel(
  edge: Edge,
  sourceNode: WorkflowNode | undefined,
): string | undefined {
  if (sourceNode?.type === 'automation') {
    const c = sourceNode.config
    if (c.kind === 'fork' && c.review && Object.values(c.review).some(Boolean)) {
      return exceptionKeys.filter(k=>c.review?.[k]===edge.id).map(k=>exceptions[k]).join(' / ') || 'Başarılı'
    }
    if(c.kind==='http')return c.error===edge.id?'Hata':'Başarılı'
    if (c.kind === 'route') return c.routes.find(r => r.edgeId === edge.id)?.value || 'Varsayılan'
    if (c.kind === 'read') {
      if (c.empty === edge.id) return c.error === edge.id ? 'Boş veya hata' : 'Kayıt yok'
      return c.error === edge.id ? 'Hata' : 'Başarılı'
    }
  }
  if (sourceNode?.type !== 'condition' || !edge.label?.trim()) return undefined
  const value = conditionValueText(sourceNode.config.rule)
  const operator = sourceNode.config.rule.operator
  const branchKey = edge.label.trim().toLowerCase()
  const fallback = branchKey === 'otherwise'

  if (!fallback && branchKey !== 'match') return edge.label.trim()
  if (sourceNode.config.group) return fallback ? 'Sağlanmadı' : 'Sağlandı'

  if (fallback) {
    switch (operator) {
      case 'gte':
        return `${value} altı`
      case 'gt':
        return `${value} ve altı`
      case 'lte':
        return `${value} üzeri`
      case 'lt':
        return `${value} ve üzeri`
      case 'eq':
        return `${value} dışında`
      case 'neq':
        return value
      case 'contains':
        return `${value} içermeyenler`
    }
  }

  switch (operator) {
    case 'gte':
      return `${value} ve üzeri`
    case 'gt':
      return `${value} üzeri`
    case 'lte':
      return `${value} ve altı`
    case 'lt':
      return `${value} altı`
    case 'eq':
      return value
    case 'neq':
      return `${value} dışında`
    case 'contains':
      return `${value} içerenler`
  }
}
