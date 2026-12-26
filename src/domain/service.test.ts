import { describe, expect, it } from 'vitest'
import { createWorkflowService, ORPHANED_BACKUP_KEY, STORAGE_KEY, type StorageLike } from './service'
import { seedAppState } from './seed'
import { personaByRole, requesterPersona, seededWorkflow } from './testkit'
import type { AppState, ConditionOperator, FormValues } from './types'

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

function envelope(state: AppState, version: number): string {
  return JSON.stringify({ version, state })
}

describe('workflow service persistence', () => {
  it('returns seeded state on first boot and persists it', () => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)

    const state = service.loadState()

    expect(state.personas).toHaveLength(3)
    expect(state.roles.map((r) => r.name)).toEqual([
      'Requester',
      'Manager',
      'Finance Manager',
    ])
    expect(state.workflows).toHaveLength(1)
    expect(state.workflows[0].name).toBe('Satın Alma Onay Akışı')
    expect(state.workflows[0].nodes).toHaveLength(7)
    expect(state.workflows[0].edges).toHaveLength(7)

    const condition = state.workflows[0].nodes.find(
      (n) => n.type === 'condition',
    )
    expect(condition).toMatchObject({
      config: { rule: { field: 'total', operator: 'gte', value: 10000 } },
    })

    // First boot writes the seed so later boots rehydrate identically.
    expect(storage.data.has(STORAGE_KEY)).toBe(true)
  })

  it('round-trips domain state through storage', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    const seeded = first.loadState()

    const mutated: AppState = {
      ...seeded,
      requests: [
        {
          id: 'req-1',
          workflowId: seeded.workflows[0].id,
          formData: { product: 'Test', total: 500 },
          status: 'in-progress',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
    }
    first.saveState(mutated)

    const second = createWorkflowService(storage)
    const rehydrated = second.loadState()

    expect(rehydrated.requests).toEqual(mutated.requests)
    expect(rehydrated).toEqual(mutated)
  })

  it('falls back to seed data when the payload is not valid JSON', () => {
    const storage = createMemoryStorage()
    storage.setItem(STORAGE_KEY, '{broken json')

    const service = createWorkflowService(storage)
    const state = service.loadState()

    expect(state).toEqual(seedAppState())
  })

  it('falls back to seed data when the payload has the wrong shape', () => {
    const storage = createMemoryStorage()
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, state: { workflows: 'nope' } }),
    )

    const service = createWorkflowService(storage)
    const state = service.loadState()

    expect(state).toEqual(seedAppState())
  })

  it('falls back to seed data when a collection holds malformed elements', () => {
    const storage = createMemoryStorage()
    const state = seedAppState()
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        state: { ...state, requests: [42], executions: [{}] },
      }),
    )

    const service = createWorkflowService(storage)
    expect(service.loadState()).toEqual(seedAppState())
  })

  it('falls back to seed data on storage version mismatch', () => {
    const storage = createMemoryStorage()
    storage.setItem(STORAGE_KEY, envelope(seedAppState(), 999))

    const service = createWorkflowService(storage)
    const state = service.loadState()

    expect(state).toEqual(seedAppState())
  })

  it('preserves an orphaned payload backup before reseeding', () => {
    const storage = createMemoryStorage()
    const orphaned = envelope(seedAppState(), 999)
    storage.setItem(STORAGE_KEY, orphaned)

    const service = createWorkflowService(storage)
    service.loadState()

    expect(storage.getItem(ORPHANED_BACKUP_KEY)).toBe(orphaned)
  })

  it('backs up corrupt JSON payloads before reseeding', () => {
    const storage = createMemoryStorage()
    storage.setItem(STORAGE_KEY, '{broken json')

    const service = createWorkflowService(storage)
    service.loadState()

    expect(storage.getItem(ORPHANED_BACKUP_KEY)).toBe('{broken json')
  })

  it('writes no orphan backup on a clean first boot', () => {
    const storage = createMemoryStorage()

    const service = createWorkflowService(storage)
    service.loadState()

    expect(storage.getItem(ORPHANED_BACKUP_KEY)).toBeNull()
  })

  it('falls back to seed data when a persisted workflow node is malformed', () => {
    const storage = createMemoryStorage()
    const state = seedAppState()
    const malformed: AppState = {
      ...state,
      workflows: [
        {
          ...state.workflows[0],
          nodes: [{ id: 'n-form', type: 'form' } as never],
        },
      ],
    }
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, state: malformed }))

    const service = createWorkflowService(storage)

    expect(service.loadState()).toEqual(seedAppState())
  })

  it('notifies subscribers when state is saved', () => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)
    service.loadState()

    let calls = 0
    const unsubscribe = service.subscribe(() => {
      calls += 1
    })

    const current = service.getState()
    service.saveState({ ...current, requests: [] })
    expect(calls).toBe(1)

    unsubscribe()
    service.saveState({ ...current })
    expect(calls).toBe(1)
  })

  it('syncs a newer state written by another service instance', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    first.loadState()
    const second = createWorkflowService(storage)
    second.loadState()

    const mutated: AppState = {
      ...first.getState(),
      requests: [
        {
          id: 'req-external',
          workflowId: first.getState().workflows[0].id,
          formData: { product: 'Harici sekme', total: 500 },
          status: 'in-progress',
          createdAt: '2026-12-21T11:00:00.000Z',
        },
      ],
    }
    first.saveState(mutated)

    expect(second.getState().requests).toHaveLength(0)
    expect(second.syncFromStorage()).toBe(true)
    expect(second.getState()).toEqual(mutated)
  })

  it('refuses to overwrite a newer external revision', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    first.loadState()
    const second = createWorkflowService(storage)
    second.loadState()

    const external: AppState = {
      ...first.getState(),
      requests: [
        {
          id: 'req-external',
          workflowId: first.getState().workflows[0].id,
          formData: { product: 'Harici sekme', total: 500 },
          status: 'in-progress',
          createdAt: '2026-12-21T11:00:00.000Z',
        },
      ],
    }
    first.saveState(external)

    expect(() =>
      second.saveState({ ...second.getState(), requests: [] }),
    ).toThrow('başka bir sekme')
    expect(second.getState()).toEqual(external)
    expect(JSON.parse(storage.getItem(STORAGE_KEY) as string).state).toEqual(external)
  })

  it('treats a lower external revision as stale instead of adopting it', () => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)
    service.loadState()
    const grown: AppState = {
      ...service.getState(),
      requests: [
        {
          id: 'req-local',
          workflowId: service.getState().workflows[0].id,
          formData: { product: 'Yerel sekme', total: 500 },
          status: 'in-progress',
          createdAt: '2026-12-21T11:00:00.000Z',
        },
      ],
    }
    service.saveState(grown)

    // A reseeded tab restarts its revision counter from scratch; its seed
    // stamp must never regress this tab's newer state.
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, revision: 1, state: seedAppState() }),
    )

    expect(service.syncFromStorage()).toBe(false)
    expect(service.getState()).toEqual(grown)
    service.saveState({ ...service.getState() })
    expect(
      JSON.parse(storage.getItem(STORAGE_KEY) as string).state.requests,
    ).toEqual(grown.requests)
  })

  it('marks persistence degraded when writes fail and recovers when they succeed', () => {
    const storage = createMemoryStorage()
    let failWrites = true
    const flaky: StorageLike = {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        if (failWrites) throw new Error('quota exceeded')
        storage.setItem(key, value)
      },
      removeItem: (key) => storage.removeItem?.(key),
    }
    const service = createWorkflowService(flaky)

    service.loadState()
    expect(service.isPersistenceDegraded()).toBe(true)

    failWrites = false
    service.saveState({ ...service.getState() })
    expect(service.isPersistenceDegraded()).toBe(false)
  })
})

function highValueFormData(): FormValues {
  return {
    product: 'Laptop ve monitör seti',
    quantity: 1,
    unitPrice: 24500,
    total: 24500,
    description: 'Yeni ekip için ekipman alımı',
  }
}

describe('workflow node configuration seam', () => {
  it('renames a start node and persists the label', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    const state = first.loadState()
    const workflow = seededWorkflow(state)

    const updated = first.configureWorkflowNode({
      workflowId: workflow.id,
      nodeId: 'n-start',
      type: 'start',
      label: 'Süreç başlangıcı',
    })

    expect(updated).toMatchObject({ id: 'n-start', label: 'Süreç başlangıcı' })
    expect(
      first.getState().workflows[0].nodes.find((node) => node.id === 'n-start')?.label,
    ).toBe('Süreç başlangıcı')

    const second = createWorkflowService(storage)
    const rehydrated = second.loadState().workflows[0]
    expect(rehydrated.nodes.find((node) => node.id === 'n-start')?.label).toBe(
      'Süreç başlangıcı',
    )
  })

  it('updates an approval node role and label atomically', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const updated = service.configureWorkflowNode({
      workflowId: workflow.id,
      nodeId: 'n-approval-manager',
      type: 'approval',
      label: 'Finans lideri onayı',
      role: 'Finance Manager',
    })

    expect(updated).toMatchObject({
      type: 'approval',
      label: 'Finans lideri onayı',
      config: { role: 'Finance Manager' },
    })
  })

  it('updates a condition rule and outgoing branch labels atomically', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const updated = service.configureWorkflowNode({
      workflowId: workflow.id,
      nodeId: 'n-condition',
      type: 'condition',
      label: 'Yüksek tutar kontrolü',
      rule: { field: 'total', operator: 'gt', value: 20000 },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'high-value' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    })

    expect(updated).toMatchObject({
      type: 'condition',
      label: 'Yüksek tutar kontrolü',
      config: { rule: { field: 'total', operator: 'gt', value: 20000 } },
    })
    const edges = service.getState().workflows[0].edges
    expect(edges.find((edge) => edge.id === 'e-condition-manager-high')?.label).toBe(
      'high-value',
    )
    expect(edges.find((edge) => edge.id === 'e-condition-manager-low')?.label).toBe(
      'otherwise',
    )
  })

  it('accepts textual equality comparisons without numeric coercion validation', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const updated = service.configureWorkflowNode({
      workflowId: workflow.id,
      nodeId: 'n-condition',
      type: 'condition',
      label: 'Ürün kontrolü',
      rule: { field: 'product', operator: 'eq', value: 'ofis mobilyası' },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'match' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    })

    expect(updated).toMatchObject({
      config: { rule: { field: 'product', operator: 'eq', value: 'ofis mobilyası' } },
    })
  })

  it('updates form fields atomically while preserving computed field rules', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const form = workflow.nodes.find((node) => node.id === 'n-form')
    if (form?.type !== 'form') throw new Error('seed form missing')
    const total = form.config.fields.find((field) => field.key === 'total')
    if (!total) throw new Error('seed total field missing')

    const updated = service.configureWorkflowNode({
      workflowId: workflow.id,
      nodeId: 'n-form',
      type: 'form',
      label: 'Satın alma formu',
      fields: [
        { key: 'product', label: 'Ürün veya hizmet', type: 'text', required: true },
        { key: 'quantity', label: 'Adet', type: 'number', required: true },
        { key: 'unitPrice', label: 'Birim fiyat', type: 'number', required: true },
        { ...total, label: 'Toplam tutar' },
        { key: 'vendor', label: 'Tedarikçi', type: 'text', required: false },
      ],
    })

    expect(updated).toMatchObject({ type: 'form', label: 'Satın alma formu' })
    if (updated.type !== 'form') throw new Error('unexpected node type')
    expect(updated.config.fields).toHaveLength(5)
    expect(updated.config.fields.some((field) => field.key === 'description')).toBe(false)
    expect(updated.config.fields.find((field) => field.key === 'vendor')).toMatchObject({
      label: 'Tedarikçi',
      type: 'text',
      required: false,
    })
    expect(updated.config.fields.find((field) => field.key === 'total')).toMatchObject({
      label: 'Toplam tutar',
      computed: { op: 'multiply', operands: ['quantity', 'unitPrice'] },
    })
  })

  it('rejects computed fields whose source operands are missing or non-numeric', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const before = service.getState().workflows[0]

    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-form',
        type: 'form',
        label: 'Form',
        fields: [
          { key: 'quantity', label: 'Adet', type: 'text', required: true },
          { key: 'unitPrice', label: 'Birim fiyat', type: 'number', required: true },
          {
            key: 'total',
            label: 'Toplam',
            type: 'number',
            required: true,
            computed: { op: 'multiply', operands: ['quantity', 'unitPrice'] },
          },
        ],
      }),
    ).toThrow('Hesaplanan alanın kaynak alanları mevcut sayı girişleri olmalı: total')

    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-form',
        type: 'form',
        label: 'Form',
        fields: [
          { key: 'unitPrice', label: 'Birim fiyat', type: 'number', required: true },
          {
            key: 'total',
            label: 'Toplam',
            type: 'number',
            required: true,
            computed: { op: 'multiply', operands: ['quantity', 'unitPrice'] },
          },
        ],
      }),
    ).toThrow('Hesaplanan alanın kaynak alanları mevcut sayı girişleri olmalı: total')
    expect(service.getState().workflows[0]).toEqual(before)
  })

  it('requires condition branches to be a complete unique outgoing-edge replacement', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const before = service.getState().workflows[0]

    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-condition',
        type: 'condition',
        label: 'Koşul',
        rule: { field: 'total', operator: 'gte', value: 10000 },
        branches: [{ edgeId: 'e-condition-manager-high', label: 'match' }],
      }),
    ).toThrow('Koşul dalı yapılandırması tüm giden bağlantıları içermeli.')
    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-condition',
        type: 'condition',
        label: 'Koşul',
        rule: { field: 'total', operator: 'gte', value: 10000 },
        branches: [
          { edgeId: 'e-condition-manager-high', label: 'match' },
          { edgeId: 'e-condition-manager-high', label: 'duplicate' },
          { edgeId: 'e-condition-manager-low', label: 'otherwise' },
        ],
      }),
    ).toThrow('Koşul dalı tekrar edemez: e-condition-manager-high')
    expect(service.getState().workflows[0]).toEqual(before)
  })

  it('exposes structured configuration validation without writing', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const before = service.getState().workflows[0]

    const formIssues = service.validateWorkflowNodeConfiguration({
      workflowId: workflow.id,
      nodeId: 'n-form',
      type: 'form',
      label: 'Form',
      fields: [
        { key: 'product', label: 'Ürün', type: 'text', required: true },
        { key: 'product', label: 'Kopya', type: 'text', required: false },
      ],
    })
    expect(formIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'form-field-key',
          index: 0,
          message: 'Form alanı anahtarları benzersiz olmalı.',
        }),
        expect.objectContaining({
          target: 'form-field-key',
          index: 1,
          message: 'Form alanı anahtarları benzersiz olmalı.',
        }),
      ]),
    )

    const conditionIssues = service.validateWorkflowNodeConfiguration({
      workflowId: workflow.id,
      nodeId: 'n-condition',
      type: 'condition',
      label: 'Koşul',
      rule: { field: 'total', operator: 'gte', value: 'not-a-number' },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'match' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    })
    expect(conditionIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'condition-value',
          message: 'Sayısal koşul operatörleri için değer geçerli bir sayı olmalı.',
        }),
      ]),
    )
    expect(service.getState().workflows[0]).toEqual(before)
  })

  it('validates condition references and branch topology against workflow semantics', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const base = {
      workflowId: workflow.id,
      nodeId: 'n-condition',
      type: 'condition' as const,
      label: 'Koşul',
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'match' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    }

    const unknownFieldIssues = service.validateWorkflowNodeConfiguration({
      ...base,
      rule: { field: 'missingTotal', operator: 'gte', value: 10000 },
    })
    expect(unknownFieldIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'condition-field',
          message: 'Koşul tanımlı bir form alanına işaret etmeli: missingTotal.',
        }),
      ]),
    )

    const textNumericIssues = service.validateWorkflowNodeConfiguration({
      ...base,
      rule: { field: 'product', operator: 'gte', value: 10000 },
    })
    expect(textNumericIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'condition-field',
          message: 'Sayısal koşul operatörleri sayı tipindeki bir form alanına bağlanmalı.',
        }),
      ]),
    )

    const multipleMatchIssues = service.validateWorkflowNodeConfiguration({
      ...base,
      rule: { field: 'total', operator: 'gte', value: 10000 },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'match' },
        { edgeId: 'e-condition-manager-low', label: 'custom-low' },
      ],
    })
    expect(multipleMatchIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'condition-branches',
          message: 'Koşul düğümünün tam olarak bir eşleşme dalı olmalı.',
        }),
      ]),
    )

    const multipleOtherwiseIssues = service.validateWorkflowNodeConfiguration({
      ...base,
      rule: { field: 'total', operator: 'gte', value: 10000 },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'otherwise' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    })
    expect(multipleOtherwiseIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'condition-branches',
          message: 'Koşul düğümünün birden fazla otherwise fallback dalı var; tam olarak bir tane olmalı.',
        }),
      ]),
    )
  })

  it('rejects invalid configuration without committing partial writes', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const before = service.getState().workflows[0]

    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-form',
        type: 'form',
        label: 'Form',
        fields: [
          { key: 'product', label: 'Ürün', type: 'text', required: true },
          { key: 'product', label: 'Kopya', type: 'text', required: false },
        ],
      }),
    ).toThrow('Form alanı anahtarları benzersiz olmalı.')
    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-condition',
        type: 'condition',
        label: 'Koşul',
        rule: { field: 'total', operator: 'gte', value: 'not-a-number' },
        branches: [
          { edgeId: 'e-condition-manager-high', label: 'match' },
          { edgeId: 'e-condition-manager-low', label: 'otherwise' },
        ],
      }),
    ).toThrow('Sayısal koşul operatörleri için değer geçerli bir sayı olmalı.')
    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-condition',
        type: 'condition',
        label: 'Koşul',
        rule: { field: 'total', operator: 'gte', value: 10000 },
        branches: [{ edgeId: 'e-form-condition', label: 'match' }],
      }),
    ).toThrow('Koşul dalı bu düğüme ait değil: e-form-condition')
    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-condition',
        type: 'condition',
        label: 'Koşul',
        rule: {
          field: 'total',
          operator: 'between' as ConditionOperator,
          value: 10000,
        },
        branches: [
          { edgeId: 'e-condition-manager-high', label: 'match' },
          { edgeId: 'e-condition-manager-low', label: 'otherwise' },
        ],
      }),
    ).toThrow('Koşul operatörü desteklenmiyor: between')
    expect(() =>
      service.configureWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'n-approval-manager',
        type: 'approval',
        label: 'Onay',
        role: 'Missing Role',
      }),
    ).toThrow('Onay rolü tanımlı değil: Missing Role')

    expect(service.getState().workflows[0]).toEqual(before)
  })

  it('applies edited condition thresholds only to new submissions', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const actor = requesterPersona(state)
    const formData = {
      ...highValueFormData(),
      unitPrice: 15000,
      total: 15000,
    }

    const original = service.submitRequest({
      workflowId: workflow.id,
      formData,
      actor,
    })
    expect(service.getRequestDetail(original.id)?.execution?.currentNodeId).toBe(
      'n-approval-manager',
    )

    service.configureWorkflowNode({
      workflowId: workflow.id,
      nodeId: 'n-condition',
      type: 'condition',
      label: 'Tutar Kontrolü',
      rule: { field: 'total', operator: 'gte', value: 20000 },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'match' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    })

    const replacement = service.submitRequest({
      workflowId: workflow.id,
      formData,
      actor,
    })
    expect(service.getRequestDetail(replacement.id)?.execution?.currentNodeId).toBe(
      'n-approval-manager-low',
    )
    expect(service.getRequestDetail(original.id)?.execution?.currentNodeId).toBe(
      'n-approval-manager',
    )
    expect(
      service.getRequestDetail(original.id)?.execution?.workflowSnapshot.nodes.find(
        (node) => node.id === 'n-condition',
      ),
    ).toMatchObject({
      config: { rule: { field: 'total', operator: 'gte', value: 10000 } },
    })
  })
})

describe('workflow graph editing seam', () => {
  it('adds, moves, and removes workflow nodes through the service', () => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const added = service.addWorkflowNode({
      workflowId: workflow.id,
      type: 'approval',
      position: { x: 1180, y: 320 },
    })

    expect(added).toMatchObject({
      type: 'approval',
      label: 'Yeni onay',
      position: { x: 1180, y: 320 },
      config: { role: 'Manager' },
    })
    expect(service.getState().workflows[0].nodes).toContainEqual(added)

    service.moveWorkflowNode({
      workflowId: workflow.id,
      nodeId: added.id,
      position: { x: 1216.5, y: 344.25 },
    })

    expect(
      service.getState().workflows[0].nodes.find((node) => node.id === added.id)
        ?.position,
    ).toEqual({ x: 1216.5, y: 344.25 })

    service.removeWorkflowNode({ workflowId: workflow.id, nodeId: added.id })

    expect(
      service.getState().workflows[0].nodes.some((node) => node.id === added.id),
    ).toBe(false)
  })

  it('adds and removes workflow edges through the service', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const form = service.addWorkflowNode({
      workflowId: workflow.id,
      type: 'form',
      position: { x: 1120, y: 120 },
    })
    const approval = service.addWorkflowNode({
      workflowId: workflow.id,
      type: 'approval',
      position: { x: 1300, y: 120 },
    })

    const added = service.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: form.id,
      targetNodeId: approval.id,
    })

    expect(added).toMatchObject({
      sourceNodeId: form.id,
      targetNodeId: approval.id,
    })
    expect(service.getState().workflows[0].edges).toContainEqual(added)

    service.removeWorkflowEdge({ workflowId: workflow.id, edgeId: added.id })

    expect(
      service.getState().workflows[0].edges.some((edge) => edge.id === added.id),
    ).toBe(false)
  })

  it('labels new condition branches deterministically', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const condition = service.addWorkflowNode({
      workflowId: workflow.id,
      type: 'condition',
      position: { x: 1120, y: 260 },
    })

    const match = service.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: condition.id,
      targetNodeId: 'n-end',
    })
    const otherwise = service.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: condition.id,
      targetNodeId: 'n-approval-manager-low',
    })

    expect(match.label).toBe('match')
    expect(otherwise.label).toBe('otherwise')
  })

  it('rejects condition branches that duplicate an already-connected branch kind', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const condition = service.addWorkflowNode({
      workflowId: workflow.id,
      type: 'condition',
      position: { x: 1120, y: 260 },
    })
    service.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: condition.id,
      targetNodeId: 'n-end',
    })

    expect(() =>
      service.addWorkflowEdge({
        workflowId: workflow.id,
        sourceNodeId: condition.id,
        targetNodeId: 'n-approval-manager-low',
        label: 'match',
      }),
    ).toThrow('Koşul düğümünün eşleşme dalı zaten bağlı.')

    service.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: condition.id,
      targetNodeId: 'n-approval-manager-low',
    })

    expect(() =>
      service.addWorkflowEdge({
        workflowId: workflow.id,
        sourceNodeId: condition.id,
        targetNodeId: 'n-approval-manager',
      }),
    ).toThrow('Koşul düğümünün eşleşme ve otherwise dalları zaten bağlı.')
    expect(() =>
      service.addWorkflowEdge({
        workflowId: workflow.id,
        sourceNodeId: condition.id,
        targetNodeId: 'n-approval-manager',
        label: 'otherwise',
      }),
    ).toThrow('Koşul düğümünün eşleşme ve otherwise dalları zaten bağlı.')
  })

  it('rejects self-loops and duplicate edges with Turkish errors', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    expect(() =>
      service.addWorkflowEdge({
        workflowId: workflow.id,
        sourceNodeId: 'n-form',
        targetNodeId: 'n-form',
      }),
    ).toThrow('Bir düğüm kendisine bağlanamaz.')
    expect(() =>
      service.addWorkflowEdge({
        workflowId: workflow.id,
        sourceNodeId: 'n-start',
        targetNodeId: 'n-form',
      }),
    ).toThrow('Bu iki düğüm arasında zaten bir bağlantı var.')
  })

  it('removes incident edges when a workflow node is removed', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    service.removeWorkflowNode({ workflowId: workflow.id, nodeId: 'n-form' })

    const next = service.getState().workflows[0]
    expect(next.nodes.some((node) => node.id === 'n-form')).toBe(false)
    expect(
      next.edges.some(
        (edge) => edge.sourceNodeId === 'n-form' || edge.targetNodeId === 'n-form',
      ),
    ).toBe(false)
  })

  it('does not commit or notify when moving a missing node', () => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const persistedBefore = storage.getItem(STORAGE_KEY)
    let notifications = 0
    const unsubscribe = service.subscribe(() => {
      notifications += 1
    })

    expect(() =>
      service.moveWorkflowNode({
        workflowId: workflow.id,
        nodeId: 'missing-node',
        position: { x: 100, y: 100 },
      }),
    ).toThrow('Düğüm bulunamadı: missing-node')

    expect(notifications).toBe(0)
    expect(storage.getItem(STORAGE_KEY)).toBe(persistedBefore)
    unsubscribe()
  })

  it('persists graph edits across service rehydration', () => {
    const storage = createMemoryStorage()
    const first = createWorkflowService(storage)
    const state = first.loadState()
    const workflow = seededWorkflow(state)

    const added = first.addWorkflowNode({
      workflowId: workflow.id,
      type: 'form',
      position: { x: 1120, y: 120 },
    })
    first.moveWorkflowNode({
      workflowId: workflow.id,
      nodeId: added.id,
      position: { x: 1136, y: 144 },
    })
    const edge = first.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: added.id,
      targetNodeId: 'n-end',
    })
    first.removeWorkflowEdge({ workflowId: workflow.id, edgeId: edge.id })
    first.removeWorkflowNode({ workflowId: workflow.id, nodeId: added.id })

    const second = createWorkflowService(storage)
    const rehydrated = second.loadState().workflows[0]

    expect(rehydrated.nodes.some((node) => node.id === added.id)).toBe(false)
    expect(rehydrated.edges.some((candidate) => candidate.id === edge.id)).toBe(false)

    const kept = first.addWorkflowNode({
      workflowId: workflow.id,
      type: 'approval',
      position: { x: 1200, y: 400 },
    })
    const third = createWorkflowService(storage)
    const hydratedAgain = third.loadState().workflows[0]
    expect(hydratedAgain.nodes.find((node) => node.id === kept.id)).toMatchObject({
      type: 'approval',
      position: { x: 1200, y: 400 },
    })
  })

  it('keeps execution snapshots isolated while new submissions use the edited graph', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const originalRequest = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    const originalExecution = service.getRequestDetail(originalRequest.id)?.execution
    expect(originalExecution?.currentNodeId).toBe('n-approval-manager')

    service.removeWorkflowEdge({
      workflowId: workflow.id,
      edgeId: 'e-condition-manager-high',
    })
    service.addWorkflowEdge({
      workflowId: workflow.id,
      sourceNodeId: 'n-condition',
      targetNodeId: 'n-end',
      label: 'match',
    })
    service.removeWorkflowNode({ workflowId: workflow.id, nodeId: 'n-approval-manager' })
    service.removeWorkflowNode({ workflowId: workflow.id, nodeId: 'n-approval-finance' })

    const editedWorkflow = service.getState().workflows[0]
    expect(service.validateWorkflow(editedWorkflow)).toEqual([])

    const replacementRequest = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    expect(service.getRequestDetail(replacementRequest.id)?.request.status).toBe('approved')

    const persistedOriginal = service.getRequestDetail(originalRequest.id)?.execution
    expect(persistedOriginal?.workflowSnapshot.edges).toContainEqual(
      expect.objectContaining({ id: 'e-condition-manager-high' }),
    )
    expect(persistedOriginal?.workflowSnapshot.nodes).toContainEqual(
      expect.objectContaining({ id: 'n-approval-manager' }),
    )

    service.approve({
      executionId: originalExecution?.id as string,
      actor: personaByRole('Manager', state),
      comment: 'Eski akış kopyasıyla devam ediyor.',
    })
    expect(service.getRequestDetail(originalRequest.id)?.execution?.currentNodeId).toBe(
      'n-approval-finance',
    )
  })
})

describe('request form read seam', () => {
  it('validates raw form input and previews computed fields without submitting', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    expect(
      service.validateRequestFormValues(workflow.id, {
        product: '',
        quantity: '0',
        unitPrice: 'abc',
        description: '',
      }),
    ).toEqual({
      product: 'Ürün zorunludur.',
      quantity: 'Adet sıfırdan büyük olmalı.',
      unitPrice: 'Birim Fiyat geçerli bir sayı olmalı.',
    })

    expect(
      service.previewComputedFormField(workflow.id, 'total', {
        quantity: '3',
        unitPrice: '3333.33',
      }),
    ).toBe(9999.99)
    expect(
      service.previewComputedFormField(workflow.id, 'total', {
        quantity: '0',
        unitPrice: '3333.33',
      }),
    ).toBeNull()
  })
})

describe('request detail read seam', () => {
  it('returns undefined for an unknown request', () => {
    const service = createWorkflowService(createMemoryStorage())
    service.loadState()

    expect(service.getRequestDetail('req-missing')).toBeUndefined()
  })

  it('joins a running request with ordered history and current position', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })

    const detail = service.getRequestDetail(request.id)

    expect(detail).toBeDefined()
    expect(detail?.request).toEqual(request)
    expect(detail?.workflow?.id).toBe(workflow.id)
    expect(detail?.submitter).toBe('Mert Aydın')
    expect(detail?.execution?.currentNodeId).toBe('n-approval-manager')
    expect(detail?.currentNode).toMatchObject({
      id: 'n-approval-manager',
      type: 'approval',
    })
    expect(detail?.history.map((event) => event.type)).toEqual([
      'submitted',
      'node-entered',
      'node-entered',
      'node-entered',
      'node-entered',
    ])
    expect(detail?.history.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5])
    expect(detail?.history.find((event) => event.nodeId === 'n-condition')?.data).toMatchObject({
      matched: true,
      branch: 'match',
    })
  })

  it('keeps decision chronology, actors, comments, and completion visible through the seam', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    let detail = service.getRequestDetail(request.id)
    const executionId = detail?.execution?.id
    expect(executionId).toBeDefined()

    service.approve({
      executionId: executionId as string,
      actor: personaByRole('Manager', state),
      comment: 'Bütçe uygun, devam edilebilir.',
    })

    detail = service.getRequestDetail(request.id)
    expect(detail?.execution?.currentNodeId).toBe('n-approval-finance')
    expect(detail?.history.at(-1)?.type).toBe('node-entered')
    expect(detail?.history.map((event) => event.seq)).toEqual(
      detail?.history.map((_, index) => index + 1),
    )
    expect(
      detail?.history.find((event) => event.type === 'approved'),
    ).toMatchObject({
      actor: 'Elif Şahin',
      nodeId: 'n-approval-manager',
      data: {
        decision: 'approved',
        comment: 'Bütçe uygun, devam edilebilir.',
      },
    })

    service.approve({
      executionId: executionId as string,
      actor: personaByRole('Finance Manager', state),
      comment: 'Finans onayı verildi.',
    })

    detail = service.getRequestDetail(request.id)
    expect(detail?.request.status).toBe('approved')
    expect(detail?.execution?.status).toBe('approved')
    expect(detail?.history.map((event) => event.type)).toEqual([
      'submitted',
      'node-entered',
      'node-entered',
      'node-entered',
      'node-entered',
      'approved',
      'node-entered',
      'approved',
      'node-entered',
      'completed',
    ])
    expect(detail?.history.at(-1)).toMatchObject({
      type: 'completed',
      actor: 'system',
      nodeId: 'n-end',
    })
  })

  it('preserves rejection details through the read seam', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)

    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    const executionId = service.getRequestDetail(request.id)?.execution?.id as string

    service.reject({
      executionId,
      actor: personaByRole('Manager', state),
      comment: 'Bu dönem bütçede karşılığı yok.',
    })

    const detail = service.getRequestDetail(request.id)
    expect(detail?.request.status).toBe('rejected')
    expect(detail?.execution?.status).toBe('rejected')
    expect(detail?.history.at(-1)).toMatchObject({
      type: 'rejected',
      actor: 'Elif Şahin',
      nodeId: 'n-approval-manager',
      data: {
        decision: 'rejected',
        comment: 'Bu dönem bütçede karşılığı yok.',
      },
    })
  })

  it('exposes failed execution error detail through the read seam', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const withoutDefaultBranch = {
      ...workflow,
      nodes: workflow.nodes.filter((node) => node.id !== 'n-approval-manager-low'),
      edges: workflow.edges.filter(
        (edge) =>
          edge.id !== 'e-condition-manager-low' && edge.id !== 'e-manager-low-end',
      ),
    }
    service.saveState({ ...state, workflows: [withoutDefaultBranch] })

    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: {
        product: 'Test donanımı',
        quantity: 1,
        unitPrice: 500,
        total: 500,
        description: 'Koşul hatası doğrulaması',
      },
      actor: requesterPersona(state),
    })

    const detail = service.getRequestDetail(request.id)
    expect(detail?.request.status).toBe('failed')
    expect(detail?.execution?.status).toBe('failed')
    expect(detail?.history.map((event) => event.type)).toEqual([
      'submitted',
      'node-entered',
      'node-entered',
      'node-entered',
      'failed',
    ])
    expect(detail?.history.find((event) => event.nodeId === 'n-condition')?.data).toMatchObject({
      matched: false,
      branch: null,
    })
    expect(detail?.history.at(-1)).toMatchObject({
      type: 'failed',
      actor: 'system',
      nodeId: 'n-condition',
      data: { error: 'Koşulun eşleşen ve varsayılan dalı yok' },
    })
  })
})

describe('rejection comment requirement', () => {
  function pendingRejectionFixture() {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    const executionId = service.getRequestDetail(request.id)?.execution?.id as string
    return { service, state, request, executionId }
  }

  it('refuses rejection without a comment and commits nothing', () => {
    const { service, state, request, executionId } = pendingRejectionFixture()

    expect(() =>
      service.reject({
        executionId,
        actor: personaByRole('Manager', state),
      }),
    ).toThrow('Reddetme açıklaması zorunludur.')

    const detail = service.getRequestDetail(request.id)
    expect(detail?.request.status).toBe('in-progress')
    expect(detail?.execution?.status).toBe('running')
    expect(detail?.history.some((event) => event.type === 'rejected')).toBe(false)
  })

  it('refuses rejection with a whitespace-only comment', () => {
    const { service, state, request, executionId } = pendingRejectionFixture()

    expect(() =>
      service.reject({
        executionId,
        actor: personaByRole('Manager', state),
        comment: '   \n\t  ',
      }),
    ).toThrow('Reddetme açıklaması zorunludur.')

    expect(service.getRequestDetail(request.id)?.request.status).toBe('in-progress')
  })

  it('still rejects with a trimmed comment preserved in history', () => {
    const { service, state, request, executionId } = pendingRejectionFixture()

    service.reject({
      executionId,
      actor: personaByRole('Manager', state),
      comment: '  Bütçe yetersiz.  ',
    })

    const detail = service.getRequestDetail(request.id)
    expect(detail?.request.status).toBe('rejected')
    expect(detail?.history.at(-1)?.data).toMatchObject({
      decision: 'rejected',
      comment: 'Bütçe yetersiz.',
    })
  })

  it('still allows approval without a comment', () => {
    const { service, state, executionId } = pendingRejectionFixture()

    const execution = service.approve({
      executionId,
      actor: personaByRole('Manager', state),
    })

    expect(execution.status).toBe('running')
  })
})

describe('decision comment normalization', () => {

  it('treats a whitespace-only approval comment as absent', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    const executionId = service.getRequestDetail(request.id)?.execution?.id as string

    service.approve({
      executionId,
      actor: personaByRole('Manager', state),
      comment: '   ',
    })

    const detail = service.getRequestDetail(request.id)
    const approval = detail?.history.find((event) => event.type === 'approved')
    expect(approval?.data).toMatchObject({ decision: 'approved' })
    expect(approval?.data && 'comment' in approval.data).toBe(false)
  })

  it('trims padded approval comments before recording them', () => {
    const service = createWorkflowService(createMemoryStorage())
    const state = service.loadState()
    const workflow = seededWorkflow(state)
    const request = service.submitRequest({
      workflowId: workflow.id,
      formData: highValueFormData(),
      actor: requesterPersona(state),
    })
    const executionId = service.getRequestDetail(request.id)?.execution?.id as string

    service.approve({
      executionId,
      actor: personaByRole('Manager', state),
      comment: '  Uygun bulundu.  ',
    })

    const detail = service.getRequestDetail(request.id)
    const approval = detail?.history.find((event) => event.type === 'approved')
    expect(approval?.data).toMatchObject({ comment: 'Uygun bulundu.' })
  })
})

describe('condition groups', () => {
  it.each(['all', 'any'] as const)('normalizes, persists and routes %s rules', mode => {
    const storage = createMemoryStorage()
    const service = createWorkflowService(storage)
    const workflowId = seededWorkflow(service.loadState()).id
    const configuration = {
      workflowId, nodeId: 'n-condition', type: 'condition' as const, label: 'Risk',
      rule: { field: 'total', operator: 'gte' as const, value: '10000' },
      group: { mode, rules: [{ field: 'quantity', operator: 'gt' as const, value: ' 5 ' }] },
      branches: [
        { edgeId: 'e-condition-manager-high', label: 'match' },
        { edgeId: 'e-condition-manager-low', label: 'otherwise' },
      ],
    }
    expect(() => service.configureWorkflowNode({
      ...configuration, group: { mode, rules: [{ field: 'product', operator: 'gt', value: 5 }] },
    })).toThrow()
    service.configureWorkflowNode(configuration)
    const restored = createWorkflowService(storage)
    const state = restored.loadState()
    const node = seededWorkflow(state).nodes.find(n => n.type === 'condition')
    expect(node?.config.group?.rules[0].value).toBe(5)
    for (const [quantity, unitPrice] of [[1, 100], [6, 100], [1, 12000], [6, 12000]]) {
      const request = restored.submitRequest({
        workflowId, actor: requesterPersona(), formData: { product: 'Test', quantity, unitPrice },
      })
      const current = restored.getState()
      const execution = current.executions.find(e => e.requestId === request.id)!
      const results = [quantity * unitPrice >= 10000, quantity > 5]
      const high = mode === 'any' ? results.some(Boolean) : results.every(Boolean)
      expect(execution.currentNodeId).toBe(high ? 'n-approval-manager' : 'n-approval-manager-low')
      expect(current.historyEvents.find(h => h.executionId === execution.id && h.nodeId === 'n-condition')?.data)
        .toMatchObject({ results, matched: high })
    }
  })
})

describe('inserting a workflow step',()=>{
  it('splits one condition branch atomically and keeps its label and target',()=>{
    const service=createWorkflowService(null,seedAppState())
    const workflow=seededWorkflow(service.getState())
    const original=workflow.edges.find(e=>e.label==='otherwise')!
    const before=structuredClone(workflow)
    const input={workflowId:workflow.id,edgeId:original.id,position:{x:0,y:0}}
    let commits=0
    service.subscribe(()=>commits++)
    const node=service.addWorkflowNode({...input,type:'timer'})
    const edited=seededWorkflow(service.getState())
    expect(edited.edges.find(e=>e.id===original.id)).toEqual({...original,targetNodeId:node.id})
    expect(edited.edges.find(e=>e.sourceNodeId===node.id)?.targetNodeId).toBe(original.targetNodeId)
    expect(edited.edges.find(e=>e.label==='match')).toEqual(before.edges.find(e=>e.label==='match'))
    expect(edited.nodes.filter(n=>n.position.x===node.position.x && n.position.y===node.position.y)).toHaveLength(1)
    expect(service.validateWorkflow(edited).filter(i=>i.severity==='error')).toEqual([])
    expect(workflow).toEqual(before)
    expect(()=>service.addWorkflowNode({...input,type:'approval',edgeId:'missing'})).toThrow()
    expect(()=>service.addWorkflowNode({...input,type:'end'})).toThrow()
    expect(commits).toBe(1)
  })
})
