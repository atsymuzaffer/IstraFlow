import { AlertTriangle, CheckCircle2, ChevronRight } from 'lucide-react'
import type { ValidationIssue } from '../../domain/service'
import type { Workflow } from '../../domain/types'
import { nodeDisplayLabel } from '../../lib/workflowNodes'

interface ValidationPanelProps {
  issues: ValidationIssue[]
  workflow: Workflow
  onSelectNode: (nodeId: string) => void
}

function countLabel(errorCount: number, warningCount: number): string {
  const parts: string[] = []
  if (errorCount > 0) parts.push(`${errorCount} hata`)
  if (warningCount > 0) parts.push(`${warningCount} uyarı`)
  return parts.join(', ')
}

/**
 * Designer validation readout. The domain service owns validation rules;
 * this floating panel only projects them and focuses the referenced node.
 */
export function ValidationPanel({ issues, workflow, onSelectNode }: ValidationPanelProps) {
  const errorCount = issues.filter((issue) => issue.severity === 'error').length
  const warningCount = issues.length - errorCount
  const nodesById = new Map(workflow.nodes.map((node) => [node.id, node]))
  const valid = issues.length === 0
  const stateClass = valid ? 'is-valid' : errorCount > 0 ? 'has-errors' : 'has-warnings'
  const Icon = valid ? CheckCircle2 : AlertTriangle

  return (
    <section
      aria-label="Akış doğrulaması"
      className={`workflow-validation-panel ${stateClass}`}
    >
      <div className="workflow-validation-header">
        <Icon size={14} strokeWidth={2} className="workflow-validation-icon" aria-hidden="true" />
        <h2 className="workflow-validation-title">Akış doğrulaması</h2>
        {valid ? (
          <span className="workflow-validation-valid">Akış geçerli</span>
        ) : (
          <span className="workflow-validation-count">{countLabel(errorCount, warningCount)}</span>
        )}
      </div>

      {!valid && (
        <ul className="workflow-validation-list">
          {issues.map((issue, index) => {
            const node = issue.nodeId ? nodesById.get(issue.nodeId) : undefined
            const body = (
              <>
                <span className="workflow-validation-issue-copy">
                  <span className="workflow-validation-issue-meta">
                    <span className="workflow-validation-severity">
                      {issue.severity === 'error' ? 'Hata' : 'Uyarı'}
                    </span>
                    <span className="workflow-validation-node">
                      {node ? nodeDisplayLabel(node) : 'Akış geneli'}
                    </span>
                  </span>
                  <span className="workflow-validation-message">{issue.message}</span>
                </span>
                {node && <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />}
              </>
            )
            return (
              <li
                key={`${issue.nodeId ?? 'workflow'}-${index}`}
                className={`workflow-validation-issue is-${issue.severity}`}
              >
                {node ? (
                  <button type="button" onClick={() => onSelectNode(node.id)}>
                    {body}
                  </button>
                ) : (
                  <div className="workflow-validation-static">{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
