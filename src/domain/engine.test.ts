import { describe, expect, it } from 'vitest'
import { createWorkflowService } from './service'
import {
  createMemoryStorage,
  edge,
  makeApprovalNode,
  makeConditionNode,
  makeFormNode,
  makeWorkflow,
  personaByRole,
  requesterPersona,
  seededWorkflow,
} from './testkit'
import type { FormValues, Workflow } from './types'

function serviceWithWorkflow(
  workflow?: Workflow,
): ReturnType<typeof createWorkflowService> {
  const storage = createMemoryStorage()
  const service = createWorkflowService(storage)
  const state = service.loadState()
  if (workflow) {
    service.saveState({ ...state, workflows: [workflow] })
  }
  return service
}

describe('validateWorkflow', () => {
  it('accepts the seeded Purchase Approval workflow', () => {
    const service = serviceWithWorkflow()
    const issues = service.validateWorkflow(seededWorkflow())
    expect(issues).toEqual([])
  })

  it('flags a workflow with no End node', () => {
    const service = serviceWithWorkflow()
    const workflow = seededWorkflow()
    const broken: Workflow = {
      ...workflow,
      nodes: workflow.nodes.filter((n) => n.type !== 'end'),
      edges: workflow.edges.filter((e) => e.targetNodeId !== 'n-end'),
    }
    const issues = service.validateWorkflow(broken)
    expect(issues.length).toBeGreaterThan(0)
    expect(issues.some((i) => i.message.includes('Bitiş'))).toBe(true)
  })

  it('flags a workflow with zero or multiple Start nodes', () => {
    const service = serviceWithWorkflow()
    const workflow = seededWorkflow()
    const noStart: Workflow = {
      ...workflow,
      nodes: workflow.nodes.filter((n) => n.type !== 'start'),
      edges: workflow.edges.filter((e) => e.sourceNodeId !== 'n-start'),
    }
    expect(
      service.validateWorkflow(noStart).some((i) => i.message.includes('Başlangıç')),
    ).toBe(true)

    const extraStart = {
      ...workflow,
      nodes: [
        ...workflow.nodes,
        {
          id: 'n-start-2',
          type: 'start' as const,
          position: { x: 0, y: 500 },
        },
      ],
    }
    expect(
      service.validateWorkflow(extraStart).some((i) =>
        i.message.includes('Başlangıç'),
      ),
    ).toBe(true)
  })

  it('flags nodes unreachable from Start', () => {
    const service = serviceWithWorkflow()
    const orphan = makeFormNode('n-orphan')
    const workflow: Workflow = {
      ...makeWorkflow({ id: 'wf-orphan' }),
      nodes: [...makeWorkflow().nodes, orphan],
    }
    const issues = service.validateWorkflow(workflow)
    expect(issues.some((i) => i.nodeId === 'n-orphan')).toBe(true)
  })

  it('flags duplicate form field keys across Form nodes', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode('t-form'),
        makeFormNode('t-form-2'),
        makeConditionNode(),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 400, y: 0 } },
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e1b', 't-form', 't-form-2'),
        edge('e2', 't-form-2', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
      ],
    })

    const issues = service.validateWorkflow(workflow)
    const duplicateIssues = issues.filter((issue) =>
      issue.message.includes('akış genelinde benzersiz olmalı'),
    )
    expect(duplicateIssues.map((issue) => issue.nodeId)).toEqual(
      expect.arrayContaining(['t-form', 't-form-2']),
    )
    expect(duplicateIssues.some((issue) => issue.message.includes('total'))).toBe(true)
  })

  it('flags computed form fields derived from other computed fields', () => {
    const service = serviceWithWorkflow()
    const form = makeFormNode('t-form')
    form.config.fields = [
      ...form.config.fields,
      {
        key: 'taxedUnitPrice',
        label: 'Vergili birim fiyat',
        type: 'number',
        required: true,
        computed: { op: 'multiply', operands: ['quantity', 'unitPrice'] },
      },
      {
        key: 'total',
        label: 'Toplam',
        type: 'number',
        required: true,
        computed: { op: 'multiply', operands: ['quantity', 'taxedUnitPrice'] },
      },
    ]
    const workflow = makeWorkflow({ nodes: [
      { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
      form,
      makeConditionNode(),
      makeApprovalNode('t-approval'),
      { id: 't-end', type: 'end', position: { x: 400, y: 0 } },
    ] })

    const issues = service.validateWorkflow(workflow)
    expect(
      issues.some(
        (issue) =>
          issue.nodeId === 't-form' &&
          issue.message.includes('kaynak alanları') &&
          issue.message.includes('total'),
      ),
    ).toBe(true)
  })

  it('flags non-End nodes without outgoing edges', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        // t-approval has no outgoing edge
      ],
    })
    const issues = service.validateWorkflow(workflow)
    expect(issues.some((i) => i.nodeId === 't-approval')).toBe(true)
  })

  it('flags Condition nodes with fewer than two labeled branches', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e5', 't-approval', 't-end'),
        // only one labeled condition branch; t-end unreachable from condition
      ],
    })
    const issues = service.validateWorkflow(workflow)
    expect(
      issues.some((i) => i.nodeId === 't-condition' && i.message.includes('dal')),
    ).toBe(true)
  })

  it('flags Condition nodes without exactly one match family and one otherwise fallback', () => {
    const service = serviceWithWorkflow()
    const noFallback = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'custom-low'),
        edge('e5', 't-approval', 't-end'),
      ],
    })
    const noFallbackIssues = service.validateWorkflow(noFallback)
    expect(
      noFallbackIssues.some(
        (issue) =>
          issue.nodeId === 't-condition' &&
          issue.severity === 'warning' &&
          issue.message.includes('otherwise'),
      ),
    ).toBe(true)

    const noMatch = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'otherwise'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
      ],
    })
    const noMatchIssues = service.validateWorkflow(noMatch)
    expect(
      noMatchIssues.some(
        (issue) => issue.nodeId === 't-condition' && issue.message.includes('eşleşme'),
      ),
    ).toBe(true)
    expect(
      noMatchIssues.some(
        (issue) => issue.nodeId === 't-condition' && issue.message.includes('tam olarak bir'),
      ),
    ).toBe(true)
  })

  it('flags Condition outgoing edges without a label', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end'), // unlabeled
        edge('e5', 't-approval', 't-end'),
      ],
    })
    const issues = service.validateWorkflow(workflow)
    expect(issues.some((i) => i.nodeId === 't-condition')).toBe(true)
  })

  it('flags invalid Condition rule configuration', () => {
    const service = serviceWithWorkflow()
    const invalidNumeric = makeWorkflow({
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 'on bin',
        }),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
    })
    const numericIssues = service.validateWorkflow(invalidNumeric)
    expect(
      numericIssues.some(
        (issue) => issue.nodeId === 't-condition' && issue.message.includes('geçerli bir sayı'),
      ),
    ).toBe(true)

    const unknownField = makeWorkflow({
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'missingTotal',
          operator: 'gte',
          value: 100,
        }),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
    })
    const fieldIssues = service.validateWorkflow(unknownField)
    expect(
      fieldIssues.some(
        (issue) => issue.nodeId === 't-condition' && issue.message.includes('form alanı'),
      ),
    ).toBe(true)

    const unsupportedOperator = makeWorkflow({
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'between' as never,
          value: 100,
        }),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
    })
    const operatorIssues = service.validateWorkflow(unsupportedOperator)
    expect(
      operatorIssues.some(
        (issue) => issue.nodeId === 't-condition' && issue.message.includes('operatör'),
      ),
    ).toBe(true)
  })

  it('flags Approval nodes with anything other than exactly one outgoing edge', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
        edge('e6', 't-approval', 't-end'),
      ],
    })
    const issues = service.validateWorkflow(workflow)
    expect(
      issues.some(
        (issue) => issue.nodeId === 't-approval' && issue.message.includes('tam olarak bir çıkış'),
      ),
    ).toBe(true)
  })

  it('flags Approval nodes targeting an undefined Role', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      nodes: [
        {
          id: 't-start',
          type: 'start',
          position: { x: 0, y: 0 },
        },
        makeFormNode(),
        makeConditionNode(),
        makeApprovalNode('t-approval', 'Ghost Role'),
        {
          id: 't-end',
          type: 'end',
          position: { x: 300, y: 0 },
        },
      ],
    })
    const issues = service.validateWorkflow(workflow)
    expect(issues.some((i) => i.nodeId === 't-approval')).toBe(true)
  })

  it('flags edges pointing at missing nodes', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
        edge('e6', 't-end', 'ghost-node'),
      ],
    })
    const issues = service.validateWorkflow(workflow)
    expect(
      issues.some(
        (issue) =>
          issue.nodeId === 't-end' &&
          issue.severity === 'error' &&
          issue.message.includes('var olmayan'),
      ),
    ).toBe(true)
  })

  it('flags ambiguous fan-out and terminal self-loop connections', () => {
    const service = serviceWithWorkflow()
    const workflow = makeWorkflow({
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e2b', 't-form', 't-end'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
        edge('e6', 't-end', 't-end'),
      ],
    })

    const issues = service.validateWorkflow(workflow)
    expect(
      issues.some(
        (issue) => issue.nodeId === 't-form' && issue.message.includes('tam olarak bir çıkış'),
      ),
    ).toBe(true)
    expect(
      issues.some(
        (issue) => issue.nodeId === 't-end' && issue.message.includes('çıkış bağlantısı olamaz'),
      ),
    ).toBe(true)
    expect(
      issues.some((issue) => issue.message.includes('kendisine bağlanamaz')),
    ).toBe(true)
  })

  it('flags duplicate node and edge ids', () => {
    const service = serviceWithWorkflow()
    const duplicateEnd = { id: 't-end', type: 'end' as const, position: { x: 500, y: 0 } }
    const workflow = makeWorkflow({
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode(),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 400, y: 0 } },
        duplicateEnd,
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
        edge('e5', 't-end', 't-end'),
      ],
    })

    const issues = service.validateWorkflow(workflow)
    expect(issues.some((issue) => issue.message.includes('Düğüm kimlikleri benzersiz olmalı'))).toBe(true)
    expect(issues.some((issue) => issue.message.includes('Bağlantı kimlikleri benzersiz olmalı'))).toBe(true)
  })
})

function purchaseFormData(total: number, extra: FormValues = {}): FormValues {
  return {
    product: 'Dizüstü bilgisayar',
    quantity: 1,
    unitPrice: total,
    total,
    description: 'Ekipman alımı',
    ...extra,
  }
}

describe('submitRequest', () => {
  it('creates a Request and Execution parked at the low-value approval', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = seededWorkflow(state)

    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: purchaseFormData(9999.99),
      actor: requesterPersona(state),
    })

    expect(request.status).toBe('in-progress')
    expect(request.workflowId).toBe(workflow.id)
    expect(request.formData.total).toBe(9999.99)

    const next = service.getState()
    expect(next.requests).toHaveLength(1)
    expect(next.executions).toHaveLength(1)

    const execution = next.executions[0]
    expect(execution.status).toBe('running')
    expect(execution.requestId).toBe(request.id)
    expect(execution.currentNodeId).toBe('n-approval-manager-low')
    expect(execution.steps).toEqual(['n-start', 'n-form', 'n-condition'])

    // Immutable snapshot: deep copy of nodes+edges at submission time.
    expect(execution.workflowSnapshot.nodes).toHaveLength(7)
    expect(execution.workflowSnapshot.edges).toHaveLength(7)
    expect(execution.workflowSnapshot.nodes).not.toBe(workflow.nodes)
    expect(execution.workflowSnapshot.nodes[0]).not.toBe(workflow.nodes[0])
    expect(execution.workflowSnapshot).toEqual({
      nodes: workflow.nodes,
      edges: workflow.edges,
    })

    const events = next.historyEvents.filter(
      (e) => e.executionId === execution.id,
    )
    expect(events.map((e) => e.type)).toEqual([
      'submitted',
      'node-entered',
      'node-entered',
      'node-entered',
      'node-entered',
    ])
    expect(events.map((e) => e.nodeId)).toEqual([
      undefined,
      'n-start',
      'n-form',
      'n-condition',
      'n-approval-manager-low',
    ])
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5])
    expect(events[0].actor).toBe('Mert Aydın')
  })

  it.each([
    ['9.999,99 altı', 9999.98, 'n-approval-manager-low'],
    ['9.999,99', 9999.99, 'n-approval-manager-low'],
    ['10.000', 10000, 'n-approval-manager'],
    ['10.000,01', 10000.01, 'n-approval-manager'],
  ])(
    'routes total %s to the expected approval path',
    (_label, total, expectedNodeId) => {
      const service = serviceWithWorkflow()
      const state = service.getState()
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        formData: purchaseFormData(total),
        actor: requesterPersona(state),
      })
      const execution = service.getState().executions[0]
      expect(execution.currentNodeId).toBe(expectedNodeId)
    },
  )

  it('derives pending approvals for the parked node role only', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(500),
      actor: requesterPersona(state),
    })
    const next = service.getState()
    const execution = next.executions[0]

    const managerInbox = service.listPendingApprovals('Manager')
    expect(managerInbox).toHaveLength(1)
    expect(managerInbox[0]).toMatchObject({
      executionId: execution.id,
      requestId: execution.requestId,
      nodeId: 'n-approval-manager-low',
      role: 'Manager',
    })
    expect(service.listPendingApprovals('Finance Manager')).toHaveLength(0)
    expect(service.listPendingApprovals('Requester')).toHaveLength(0)
  })

  it('compares monetary thresholds without floating-point drift', () => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)
    service.loadState()
    const workflow = makeWorkflow({
      id: 'wf-drift',
      nodes: [
        {
          id: 't-start',
          type: 'start',
          position: { x: 0, y: 0 },
        },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 435,
        }),
        makeApprovalNode('t-approval'),
        {
          id: 't-end',
          type: 'end',
          position: { x: 300, y: 0 },
        },
      ],
    })
    const state = service.getState()
    service.saveState({ ...state, workflows: [workflow] })

    // 4.35 * 100 === 434.99999999999994 in IEEE-754; the true value is 435.
    service.submitRequest({
      workflowId: 'wf-drift',
      formData: { product: 'Hizmet', total: 4.35 * 100 },
      actor: requesterPersona(state),
    })

    const execution = service.getState().executions[0]
    expect(execution.currentNodeId).toBe('t-approval')
  })

  it('rejects submission when required form fields are missing', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        formData: { quantity: 1, unitPrice: 10, total: 10 },
        actor: requesterPersona(state),
      }),
    ).toThrow(/product/i)
    expect(service.getState().requests).toHaveLength(0)
    expect(service.getState().executions).toHaveLength(0)
  })

  it('rejects non-numeric and negative values for number fields', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const actor = requesterPersona(state)
    const workflowId = seededWorkflow(state).id

    expect(() =>
      service.submitRequest({
        workflowId,
        formData: purchaseFormData(100, { total: 'abc' }),
        actor,
      }),
    ).toThrow()
    expect(() =>
      service.submitRequest({
        workflowId,
        formData: purchaseFormData(100, { total: -1 }),
        actor,
      }),
    ).toThrow()
    expect(() =>
      service.submitRequest({
        workflowId,
        formData: purchaseFormData(100, { total: Number.NaN }),
        actor,
      }),
    ).toThrow()
    expect(service.getState().requests).toHaveLength(0)
  })

  it('rejects whitespace-only required text fields', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()

    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        formData: purchaseFormData(100, { product: '   ' }),
        actor: requesterPersona(state),
      }),
    ).toThrow(/product/)
    expect(service.getState().requests).toHaveLength(0)
  })

  it('does not persist undeclared form data keys', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()

    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(100, { injected: 'unexpected' }),
      actor: requesterPersona(state),
    })

    expect(request.formData.injected).toBeUndefined()
  })

  it('blocks submission on an invalid workflow', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = seededWorkflow(state)
    const broken: Workflow = {
      ...workflow,
      nodes: workflow.nodes.filter((n) => n.type !== 'end'),
      edges: workflow.edges.filter((e) => e.targetNodeId !== 'n-end'),
    }
    service.saveState({ ...state, workflows: [broken] })

    expect(() =>
      service.submitRequest({
        workflowId: workflow.id,
        formData: purchaseFormData(100),
        actor: requesterPersona(state),
      }),
    ).toThrow()
    expect(service.getState().requests).toHaveLength(0)
  })

  it('throws for an unknown workflow id', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: 'wf-missing',
        formData: purchaseFormData(100),
        actor: requesterPersona(state),
      }),
    ).toThrow()
  })
})

describe('approve and reject', () => {
  it('completes a low-value request after Manager approval', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(2500),
      actor: requesterPersona(state),
    })
    const execution = service.getState().executions[0]

    const manager = personaByRole('Manager', service.getState())
    const approved = service.approve({
      executionId: execution.id,
      actor: manager,
      comment: 'Bütçe uygun.',
    })

    expect(approved.status).toBe('approved')
    expect(approved.currentNodeId).toBe('n-end')
    expect(approved.steps).toEqual([
      'n-start',
      'n-form',
      'n-condition',
      'n-approval-manager-low',
      'n-end',
    ])

    const next = service.getState()
    expect(next.requests[0].status).toBe('approved')
    expect(next.requests[0].id).toBe(request.id)

    const events = next.historyEvents.filter(
      (e) => e.executionId === execution.id,
    )
    expect(events.map((e) => e.type)).toEqual([
      'submitted',
      'node-entered',
      'node-entered',
      'node-entered',
      'node-entered',
      'approved',
      'node-entered',
      'completed',
    ])
    const approvedEvent = events.find((e) => e.type === 'approved')
    expect(approvedEvent?.actor).toBe('Elif Şahin')
    expect(approvedEvent?.data).toMatchObject({
      decision: 'approved',
      comment: 'Bütçe uygun.',
    })
    expect(service.listPendingApprovals('Manager')).toHaveLength(0)
  })

  it('routes a high-value request through Manager then Finance Manager', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(25000),
      actor: requesterPersona(state),
    })
    const execution = service.getState().executions[0]
    expect(execution.currentNodeId).toBe('n-approval-manager')

    const manager = personaByRole('Manager', service.getState())
    const finance = personaByRole('Finance Manager', service.getState())

    // Manager approves → execution parks at the Finance approval.
    const afterManager = service.approve({
      executionId: execution.id,
      actor: manager,
    })
    expect(afterManager.status).toBe('running')
    expect(afterManager.currentNodeId).toBe('n-approval-finance')

    // While pending at Finance, Manager's inbox no longer lists it.
    expect(service.listPendingApprovals('Manager')).toHaveLength(0)
    const financeInbox = service.listPendingApprovals('Finance Manager')
    expect(financeInbox).toHaveLength(1)
    expect(financeInbox[0].nodeId).toBe('n-approval-finance')

    const afterFinance = service.approve({
      executionId: execution.id,
      actor: finance,
    })
    expect(afterFinance.status).toBe('approved')
    expect(service.getState().requests[0].status).toBe('approved')
    expect(service.listPendingApprovals('Finance Manager')).toHaveLength(0)
  })

  it('terminates the execution as rejected with a history event', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(500),
      actor: requesterPersona(state),
    })
    const execution = service.getState().executions[0]
    const manager = personaByRole('Manager', service.getState())

    const rejected = service.reject({
      executionId: execution.id,
      actor: manager,
      comment: 'Bütçe aşılıyor.',
    })

    expect(rejected.status).toBe('rejected')
    expect(service.getState().requests[0].status).toBe('rejected')

    const events = service
      .getState()
      .historyEvents.filter((e) => e.executionId === execution.id)
    const rejectedEvent = events.find((e) => e.type === 'rejected')
    expect(rejectedEvent?.actor).toBe('Elif Şahin')
    expect(rejectedEvent?.data).toMatchObject({
      decision: 'rejected',
      comment: 'Bütçe aşılıyor.',
    })
    expect(events.at(-1)?.type).toBe('rejected')
    expect(service.listPendingApprovals('Manager')).toHaveLength(0)

    // Terminal: further decisions are refused.
    expect(() =>
      service.approve({ executionId: execution.id, actor: manager }),
    ).toThrow()
    expect(() =>
      service.reject({ executionId: execution.id, actor: manager }),
    ).toThrow()
  })

  it('refuses a decision from a persona outside the node role', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(500),
      actor: requesterPersona(state),
    })
    const execution = service.getState().executions[0]
    const finance = personaByRole('Finance Manager', service.getState())

    expect(() =>
      service.approve({ executionId: execution.id, actor: finance }),
    ).toThrow(/rol/)
    expect(() =>
      service.reject({ executionId: execution.id, actor: finance }),
    ).toThrow(/rol/)
    expect(service.getState().executions[0].status).toBe('running')
  })

  it('refuses decisions on unknown or non-parked executions', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const manager = personaByRole('Manager', state)

    expect(() =>
      service.approve({ executionId: 'exec-missing', actor: manager }),
    ).toThrow()

    service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(500),
      actor: requesterPersona(state),
    })
    const execution = service.getState().executions[0]
    service.approve({ executionId: execution.id, actor: manager })

    // Now approved — a second decision must fail.
    expect(() =>
      service.approve({ executionId: execution.id, actor: manager }),
    ).toThrow()
  })
})

describe('computed totals (monetary consistency)', () => {
  function purchaseInput(
    quantity: number,
    unitPrice: number,
    extra: FormValues = {},
  ): FormValues {
    return {
      product: 'Monitör',
      quantity,
      unitPrice,
      description: 'Ekipman alımı',
      ...extra,
    }
  }

  it('computes total exactly from quantity × unitPrice (2 × 5000 = 10000)', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseInput(2, 5000),
      actor: requesterPersona(state),
    })
    expect(request.formData.total).toBe(10000)
    // 10.000 is on the high-value path: Manager then Finance.
    expect(service.getState().executions[0].currentNodeId).toBe('n-approval-manager')
  })

  it('computes 3 × 3333.33 exactly as 9999.99 without float drift', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseInput(3, 3333.33),
      actor: requesterPersona(state),
    })
    // IEEE-754 would produce 9999.989999999998 — the exact decimal is 9999.99.
    expect(request.formData.total).toBe(9999.99)
    // 9.999,99 is below the threshold: Manager-only path.
    expect(service.getState().executions[0].currentNodeId).toBe('n-approval-manager-low')
  })

  it('computes 2 × 5000.01 exactly as 10000.02', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseInput(2, 5000.01),
      actor: requesterPersona(state),
    })
    expect(request.formData.total).toBe(10000.02)
    expect(service.getState().executions[0].currentNodeId).toBe('n-approval-manager')
  })

  it('rejects a manually supplied total that mismatches the computed value', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        // 2 × 5000 = 10000 — the supplied 9999 does not match.
        formData: purchaseInput(2, 5000, { total: 9999 }),
        actor: requesterPersona(state),
      }),
    ).toThrow(/uyuşmuyor/)
    expect(service.getState().requests).toHaveLength(0)
    expect(service.getState().executions).toHaveLength(0)
  })

  it('accepts a matching supplied total and stores the computed value', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseInput(2, 5000, { total: 10000 }),
      actor: requesterPersona(state),
    })
    expect(request.formData.total).toBe(10000)
  })

  it.each([
    ['zero quantity', 0, 5000],
    ['negative quantity', -2, 5000],
    ['zero unit price', 2, 0],
    ['negative unit price', 2, -5000],
  ])('rejects %s', (_label, quantity, unitPrice) => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        formData: purchaseInput(quantity, unitPrice),
        actor: requesterPersona(state),
      }),
    ).toThrow()
    expect(service.getState().requests).toHaveLength(0)
  })

  it('rejects a non-numeric manually supplied total', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        formData: purchaseInput(2, 5000, { total: 'abc' }),
        actor: requesterPersona(state),
      }),
    ).toThrow()
    expect(service.getState().requests).toHaveLength(0)
  })

  it('rounds products beyond two decimals half-up to kuruş', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      // 1 × 2.005 = 2.005 in exact decimal — rounds half-up to 2.01.
      formData: purchaseInput(1, 2.005),
      actor: requesterPersona(state),
    })
    expect(request.formData.total).toBe(2.01)
  })

  it('rounds down when the dropped digits are below half a kuruş', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const request = service.submitRequest({
      workflowId: seededWorkflow(state).id,
      // 1 × 2.004 = 2.004 — rounds down to 2.00.
      formData: purchaseInput(1, 2.004),
      actor: requesterPersona(state),
    })
    expect(request.formData.total).toBe(2)
  })

  it('rejects operands printed in exponent notation', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        // 1e21 has no exact decimal representation in range.
        formData: purchaseInput(1, 1e21),
        actor: requesterPersona(state),
      }),
    ).toThrow(/hesaplanamadı/)
    expect(service.getState().requests).toHaveLength(0)
  })

  it('rejects operands whose integer scaling exceeds the exact range', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    expect(() =>
      service.submitRequest({
        workflowId: seededWorkflow(state).id,
        // 17 significant decimals — the scaled integer passes 2^53.
        formData: purchaseInput(1, 0.30000000000000004),
        actor: requesterPersona(state),
      }),
    ).toThrow(/hesaplanamadı/)
    expect(service.getState().requests).toHaveLength(0)
  })

  it('routes the computed totals across the ₺10.000 threshold correctly', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const actor = requesterPersona(state)
    const workflowId = seededWorkflow(state).id

    // 9.999,99 — below threshold: Manager-only path.
    service.submitRequest({
      workflowId,
      formData: purchaseInput(3, 3333.33),
      actor,
    })
    // 10.000 — at threshold: Manager + Finance path.
    service.submitRequest({
      workflowId,
      formData: purchaseInput(2, 5000),
      actor,
    })
    // 10.000,02 — above threshold: Manager + Finance path.
    service.submitRequest({
      workflowId,
      formData: purchaseInput(2, 5000.01),
      actor,
    })

    const executions = service.getState().executions
    expect(executions.map((e) => e.currentNodeId)).toEqual([
      'n-approval-manager-low',
      'n-approval-manager',
      'n-approval-manager',
    ])
  })
})

describe('execution failures', () => {
  it('fails when a Condition has no matching branch and no default', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = makeWorkflow({
      id: 'wf-no-default',
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 1000,
        }),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e5', 't-approval', 't-end'),
      ],
    })
    service.saveState({ ...state, workflows: [workflow] })

    service.submitRequest({
      workflowId: 'wf-no-default',
      formData: { product: 'Kırtasiye', total: 50 },
      actor: requesterPersona(state),
    })

    const execution = service.getState().executions[0]
    expect(execution.status).toBe('failed')
    expect(execution.currentNodeId).toBe('t-condition')

    const events = service
      .getState()
      .historyEvents.filter((e) => e.executionId === execution.id)
    expect(events.at(-1)?.type).toBe('failed')
    expect(events.at(-1)?.data).toMatchObject({
      error: expect.stringContaining('dal'),
    })
  })

  it('transitions the request to failed when the execution fails', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = makeWorkflow({
      id: 'wf-no-default-req',
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 1000,
        }),
        makeApprovalNode('t-approval'),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e5', 't-approval', 't-end'),
      ],
    })
    service.saveState({ ...state, workflows: [workflow] })

    const request = service.submitRequest({
      workflowId: 'wf-no-default-req',
      formData: { product: 'Kırtasiye', total: 50 },
      actor: requesterPersona(state),
    })

    const execution = service.getState().executions[0]
    expect(execution.status).toBe('failed')
    expect(service.getState().requests[0].status).toBe('failed')
    expect(service.getState().requests[0].id).toBe(request.id)

    // Terminal: a failed execution refuses further decisions.
    const manager = personaByRole('Manager', service.getState())
    expect(() =>
      service.approve({ executionId: execution.id, actor: manager }),
    ).toThrow()
    expect(() =>
      service.reject({ executionId: execution.id, actor: manager }),
    ).toThrow()
    expect(service.getState().executions[0].status).toBe('failed')
    expect(service.listPendingApprovals()).toHaveLength(0)
  })

  it('transitions the request to failed at the step cap', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = makeWorkflow({
      id: 'wf-loop-req',
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 1,
        }),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-form', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
      ],
    })
    service.saveState({ ...state, workflows: [workflow] })

    service.submitRequest({
      workflowId: 'wf-loop-req',
      formData: { product: 'Döngü', total: 500 },
      actor: requesterPersona(state),
    })

    expect(service.getState().executions[0].status).toBe('failed')
    expect(service.getState().requests[0].status).toBe('failed')
  })

  it('preserves failed executions and requests across rehydration', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    const state = first.loadState()
    const workflow = makeWorkflow({
      id: 'wf-loop-persist',
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 1,
        }),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-form', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
      ],
    })
    first.saveState({ ...state, workflows: [workflow] })
    first.submitRequest({
      workflowId: 'wf-loop-persist',
      formData: { product: 'Döngü', total: 500 },
      actor: requesterPersona(state),
    })

    // Simulate a page refresh over the same storage.
    const second = createWorkflowService(storage)
    const restored = second.loadState()
    expect(restored.executions[0].status).toBe('failed')
    expect(restored.requests[0].status).toBe('failed')

    const failedEvent = restored.historyEvents.find((e) => e.type === 'failed')
    expect(failedEvent).toBeDefined()
  })

  it('fails a cyclic workflow at the node-transition cap', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = makeWorkflow({
      id: 'wf-loop',
      nodes: [
        { id: 't-start', type: 'start', position: { x: 0, y: 0 } },
        makeFormNode(),
        makeConditionNode('t-condition', {
          field: 'total',
          operator: 'gte',
          value: 1,
        }),
        { id: 't-end', type: 'end', position: { x: 300, y: 0 } },
      ],
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-form', 'match'), // cycle back
        edge('e4', 't-condition', 't-end', 'otherwise'),
      ],
    })
    service.saveState({ ...state, workflows: [workflow] })

    service.submitRequest({
      workflowId: 'wf-loop',
      formData: { product: 'Döngü', total: 500 },
      actor: requesterPersona(state),
    })

    const execution = service.getState().executions[0]
    expect(execution.status).toBe('failed')

    const events = service
      .getState()
      .historyEvents.filter((e) => e.executionId === execution.id)
    const failedEvent = events.find((e) => e.type === 'failed')
    expect(failedEvent).toBeDefined()
    // The cap bounds history growth — no unbounded loop.
    expect(events.length).toBeLessThanOrEqual(105)
  })

  it('enforces the transition cap cumulatively across parked resumes', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = makeWorkflow({
      id: 'wf-loop-park',
      edges: [
        edge('e1', 't-start', 't-form'),
        edge('e2', 't-form', 't-condition'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        // Approval sends the flow back to the form — a cycle that parks
        // between laps, so each advance pass stays under the cap alone.
        edge('e5', 't-approval', 't-form'),
      ],
    })
    service.saveState({ ...state, workflows: [workflow] })

    service.submitRequest({
      workflowId: 'wf-loop-park',
      formData: { product: 'Döngü', total: 500 },
      actor: requesterPersona(state),
    })
    const executionId = service.getState().executions[0].id
    const manager = personaByRole('Manager', service.getState())

    let decisions = 0
    while (
      service.getState().executions[0].status === 'running' &&
      decisions < 40
    ) {
      service.approve({ executionId, actor: manager })
      decisions += 1
    }

    const execution = service.getState().executions[0]
    expect(execution.status).toBe('failed')
    expect(decisions).toBeLessThan(40)

    const events = service
      .getState()
      .historyEvents.filter((e) => e.executionId === executionId)
    // 4 entries on submit + 3 per approval; the 101st entry is refused.
    expect(events.filter((e) => e.type === 'node-entered')).toHaveLength(100)
    expect(events.at(-1)?.type).toBe('failed')
  })

  it('scopes condition branches to the condition node outgoing edges', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    const workflow = makeWorkflow({
      id: 'wf-decoy-label',
      edges: [
        edge('e1', 't-start', 't-form'),
        // Decoy: a labelled edge that is not a condition outgoing edge,
        // ordered before the real branches so a graph-wide label scan
        // would wrongly pick it for the match branch.
        edge('e2', 't-form', 't-condition', 'aaa-decoy'),
        edge('e3', 't-condition', 't-approval', 'match'),
        edge('e4', 't-condition', 't-end', 'otherwise'),
        edge('e5', 't-approval', 't-end'),
      ],
    })
    service.saveState({ ...state, workflows: [workflow] })

    service.submitRequest({
      workflowId: 'wf-decoy-label',
      formData: { product: 'Kırtasiye', total: 500 },
      actor: requesterPersona(state),
    })

    const execution = service.getState().executions[0]
    expect(execution.status).toBe('running')
    expect(execution.currentNodeId).toBe('t-approval')
  })
})

describe('snapshot isolation and persistence', () => {
  it('keeps in-flight executions on their submission snapshot', () => {
    const service = serviceWithWorkflow()
    const state = service.getState()
    service.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(500),
      actor: requesterPersona(state),
    })
    const execution = service.getState().executions[0]

    // Designer edits the live workflow: retarget the parked node's role and
    // remove its outgoing edge. The snapshot must be unaffected.
    const edited = seededWorkflow(service.getState())
    const mutatedNodes = edited.nodes.map((n) =>
      n.type === 'approval' && n.id === 'n-approval-manager-low'
        ? { ...n, config: { role: 'Finance Manager' } }
        : n,
    )
    const mutatedEdges = edited.edges.filter(
      (e) => e.id !== 'e-manager-low-end',
    )
    service.saveState({
      ...service.getState(),
      workflows: [
        { ...edited, nodes: mutatedNodes, edges: mutatedEdges },
      ],
    })

    // The stored snapshot still shows the original role and edge.
    const stored = service.getState().executions[0]
    const snapshotNode = stored.workflowSnapshot.nodes.find(
      (n) => n.id === 'n-approval-manager-low',
    )
    expect(snapshotNode).toMatchObject({
      config: { role: 'Manager' },
    })

    // Manager can still approve — proving the decision ran on the snapshot,
    // not the edited workflow (which would demand Finance Manager + no edge).
    const manager = personaByRole('Manager', service.getState())
    const approved = service.approve({
      executionId: execution.id,
      actor: manager,
    })
    expect(approved.status).toBe('approved')
    expect(service.getState().requests[0].status).toBe('approved')
  })

  it('restores requests, executions and history after rehydration', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    const state = first.loadState()
    first.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(25000),
      actor: requesterPersona(state),
    })
    const before = first.getState()

    // Simulate a page refresh: a brand-new service over the same storage.
    const second = createWorkflowService(storage)
    const restored = second.loadState()

    expect(restored.requests).toEqual(before.requests)
    expect(restored.executions).toEqual(before.executions)
    expect(restored.historyEvents).toEqual(before.historyEvents)

    const execution = restored.executions[0]
    expect(execution.status).toBe('running')
    expect(execution.currentNodeId).toBe('n-approval-manager')

    // In-flight execution continues correctly after the refresh.
    const manager = personaByRole('Manager', restored)
    const approved = second.approve({
      executionId: execution.id,
      actor: manager,
    })
    expect(approved.currentNodeId).toBe('n-approval-finance')
    expect(second.getState().requests[0].status).toBe('in-progress')
  })

  it('restores decision history and pending approvals after rehydration', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    const state = first.loadState()
    first.submitRequest({
      workflowId: seededWorkflow(state).id,
      formData: purchaseFormData(25000),
      actor: requesterPersona(state),
    })
    const execution = first.getState().executions[0]
    first.approve({
      executionId: execution.id,
      actor: personaByRole('Manager', first.getState()),
      comment: 'Yönetici onayı tamam.',
    })

    // Refresh before Finance decides: the Manager decision and the derived
    // Finance pending approval must both survive intact.
    const second = createWorkflowService(storage)
    const restored = second.loadState()
    const restoredEvents = restored.historyEvents.filter(
      (event) => event.executionId === execution.id,
    )
    const managerDecision = restoredEvents.find((event) => event.type === 'approved')
    expect(managerDecision).toMatchObject({
      actor: 'Elif Şahin',
      data: { decision: 'approved', comment: 'Yönetici onayı tamam.' },
    })
    expect(second.listPendingApprovals('Finance Manager')).toHaveLength(1)
    expect(second.listPendingApprovals('Manager')).toHaveLength(0)

    second.approve({
      executionId: execution.id,
      actor: personaByRole('Finance Manager', restored),
      comment: 'Finans onayı verildi.',
    })

    // Refresh after completion: both decisions remain in append-only history.
    const third = createWorkflowService(storage)
    const completed = third.loadState()
    const completedEvents = completed.historyEvents
      .filter((event) => event.executionId === execution.id)
      .sort((a, b) => a.seq - b.seq)
    expect(
      completedEvents
        .filter((event) => event.type === 'approved')
        .map((event) => [event.actor, event.data?.comment]),
    ).toEqual([
      ['Elif Şahin', 'Yönetici onayı tamam.'],
      ['Zeynep Kaya', 'Finans onayı verildi.'],
    ])
    expect(completed.requests[0].status).toBe('approved')
  })
})
