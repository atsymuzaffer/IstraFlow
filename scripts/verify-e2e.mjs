// End-to-end acceptance matrix: golden paths, rejections, monetary boundaries,
// persona isolation, persistence, workflow editing/snapshots, validation,
// failure handling, and duplicate-action safety. Uses isolated browser storage
// per scenario and inspects the real persisted engine state after UI actions.
// Usage: node scripts/verify-e2e.mjs [baseUrl]

import { launchSystemBrowser } from './browser.mjs'

const BASE = process.argv[2] ?? 'http://localhost:5173'
const STORAGE_KEY = 'istraflow:state:v1'
const results = []
const consoleErrors = []

function check(name, actual, expected) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected)
  results.push({ name, pass, actual, expected })
}

function checkTrue(name, cond, detail = '') {
  results.push({ name, pass: !!cond, actual: detail || cond, expected: true })
}

const browser = await launchSystemBrowser()
if (!browser) throw new Error('No system Chrome/Edge channel available')

async function scenarioPage(scenario) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (error) => consoleErrors.push(`${scenario} pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${scenario} console: ${message.text()}`)
  })
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('h1')
  return page
}

async function closePage(page) {
  if (!page.isClosed()) await page.close()
}

async function domainState(page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw).state : null
  }, STORAGE_KEY)
}

function requestByProduct(state, product) {
  return state.requests.find((request) => request.formData.product === product)
}

function executionForRequest(state, request) {
  return state.executions.find((execution) => execution.requestId === request.id)
}

function eventsForExecution(state, execution) {
  return state.historyEvents
    .filter((event) => event.executionId === execution.id)
    .sort((a, b) => a.seq - b.seq)
}

async function selectPersona(page, namePattern) {
  await page.getByLabel('Demo personaları değiştir').click()
  await page.getByRole('option', { name: namePattern }).click()
  await page.waitForTimeout(100)
}

async function openInbox(page) {
  await page.getByRole('button', { name: 'Onaylar', exact: true }).click()
  await page.waitForSelector('h1:has-text("Onaylar")')
}

async function openRequests(page) {
  await page.getByRole('button', { name: 'Talepler', exact: true }).click()
  await page.waitForSelector('h1:has-text("Talepler")')
}

async function openDesigner(page) {
  await page.getByRole('button', { name: 'Akış Tasarımı', exact: true }).click()
  await page.waitForSelector('.react-flow__node')
  await page.waitForTimeout(220)
}

async function createRequest(page, { product, quantity, unitPrice, description = '', doubleSubmit = false }) {
  await openRequests(page)
  await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
  await page.waitForSelector('text=Talebinize uygun iş akışını seçin.')
  await page.getByRole('button', { name: 'Devam et' }).click()
  await page.locator('#field-product').fill(product)
  await page.locator('#field-quantity').fill(String(quantity))
  await page.locator('#field-unitPrice').fill(String(unitPrice))
  if (description) await page.locator('#field-description').fill(description)
  const submit = page.getByRole('button', { name: 'Talebi Oluştur' })
  if (doubleSubmit) await submit.dblclick()
  else await submit.click()
  await page.waitForSelector('text=Talebiniz oluşturuldu')
  const state = await domainState(page)
  const request = requestByProduct(state, product)
  await page.getByRole('button', { name: 'Talep listesine dön' }).click()
  await page.waitForTimeout(140)
  return request
}

async function fillInvalidRequest(page, product) {
  await openRequests(page)
  await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
  await page.waitForSelector('text=Talebinize uygun iş akışını seçin.')
  await page.getByRole('button', { name: 'Devam et' }).click()
  await page.locator('#field-product').fill(product)
  await page.locator('#field-quantity').fill('1')
  await page.locator('#field-unitPrice').fill('500')
  return page.getByRole('button', { name: 'Talebi Oluştur' })
}

async function waitForEventCount(page, executionId, type, count) {
  await page.waitForFunction(
    ({ key, executionId: id, type: eventType, count: expected }) => {
      const raw = localStorage.getItem(key)
      if (!raw) return false
      const state = JSON.parse(raw).state
      return (
        state.historyEvents.filter(
          (event) => event.executionId === id && event.type === eventType,
        ).length >= expected
      )
    },
    { key: STORAGE_KEY, executionId, type, count },
  )
}

function inboxRow(page, product) {
  return page
    .getByRole('region', { name: 'Onay listesi' })
    .locator('button', { hasText: product })
    .first()
}

async function approveRequest(page, product, comment, { double = false } = {}) {
  await openInbox(page)
  const row = inboxRow(page, product)
  await row.waitFor()
  await row.click()
  const state = await domainState(page)
  const execution = executionForRequest(state, requestByProduct(state, product))
  const beforeCount = eventsForExecution(state, execution).filter((event) => event.type === 'approved').length
  await page.getByLabel('Karar açıklaması').fill(comment)
  const button = page.getByRole('button', { name: 'Onayla', exact: true })
  if (double) await button.dblclick()
  else await button.click()
  await waitForEventCount(page, execution.id, 'approved', beforeCount + 1)
  await page.waitForTimeout(120)
  return execution.id
}

async function rejectRequest(page, product, comment) {
  await openInbox(page)
  const row = inboxRow(page, product)
  await row.waitFor()
  await row.click()
  const state = await domainState(page)
  const execution = executionForRequest(state, requestByProduct(state, product))
  const beforeCount = eventsForExecution(state, execution).filter((event) => event.type === 'rejected').length
  await page.getByLabel('Karar açıklaması').fill(comment)
  await page.getByRole('button', { name: 'Reddet' }).click()
  await waitForEventCount(page, execution.id, 'rejected', beforeCount + 1)
  await page.waitForTimeout(120)
  return execution.id
}

async function inboxRowVisible(page, product) {
  return inboxRow(page, product).isVisible().catch(() => false)
}

async function openRequestDetail(page, product) {
  await openRequests(page)
  await page.locator('button', { hasText: product }).first().click()
  await page.getByRole('heading', { name: product, exact: true }).waitFor()
}

async function deleteNode(page, nodeId) {
  const node = page.locator(`.react-flow__node[data-id="${nodeId}"]`)
  await node.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Delete')
  await page.waitForFunction(
    ({ key, nodeId: id }) => {
      const raw = localStorage.getItem(key)
      if (!raw) return false
      const workflow = JSON.parse(raw).state.workflows[0]
      return !workflow.nodes.some((node) => node.id === id)
    },
    { key: STORAGE_KEY, nodeId },
  )
}

async function scenarioLowValue() {
  const page = await scenarioPage('S1 low-value')
  try {
    await createRequest(page, {
      product: 'S1 Düşük Tutar',
      quantity: 1,
      unitPrice: '5000',
      description: 'Düşük tutarlı kabul senaryosu',
    })

    await openInbox(page)
    checkTrue('S1 requester cannot see approval work', !(await inboxRowVisible(page, 'S1 Düşük Tutar')))
    await selectPersona(page, /Zeynep Kaya/)
    checkTrue('S1 finance does not receive low-value request', !(await inboxRowVisible(page, 'S1 Düşük Tutar')))
    await selectPersona(page, /Elif Şahin/)
    checkTrue('S1 manager receives low-value request', await inboxRowVisible(page, 'S1 Düşük Tutar'))

    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('h1:has-text("Onaylar")')
    checkTrue('S7 pending approval survives refresh', await inboxRowVisible(page, 'S1 Düşük Tutar'))

    const executionId = await approveRequest(page, 'S1 Düşük Tutar', 'Bütçe uygun.')
    let state = await domainState(page)
    let request = requestByProduct(state, 'S1 Düşük Tutar')
    let execution = executionForRequest(state, request)
    let events = eventsForExecution(state, execution)
    check('S1 low-value request completes approved', [request.status, execution.status], ['approved', 'approved'])
    check('S1 low-value terminal node', execution.currentNodeId, 'n-end')
    checkTrue(
      'S1 timeline records manager decision and actor',
      events.some(
        (event) =>
          event.type === 'approved' &&
          event.actor === 'Elif Şahin' &&
          event.data?.comment === 'Bütçe uygun.',
      ),
      JSON.stringify(events),
    )
    checkTrue('S1 completed request leaves inbox', !(await inboxRowVisible(page, 'S1 Düşük Tutar')))
    checkTrue(
      'S6 completed request cannot be approved again',
      !(await page.getByRole('button', { name: 'Onayla', exact: true }).isVisible().catch(() => false)),
    )

    await openRequestDetail(page, 'S1 Düşük Tutar')
    checkTrue('S1 timeline submit event visible', await page.getByText('Talep oluşturuldu').isVisible())
    checkTrue('S1 timeline condition explanation visible', await page.getByText(/koşulu sağlanmadı/).isVisible())
    checkTrue('S1 timeline approval visible', await page.getByText(/kararı: onaylandı/).isVisible())
    checkTrue('S1 timeline completion visible', await page.getByText('Akış tamamlandı').isVisible())
  } finally {
    await closePage(page)
  }
}

async function scenarioHighValue() {
  const page = await scenarioPage('S2 high-value')
  try {
    await createRequest(page, {
      product: 'S2 Yüksek Tutar',
      quantity: 1,
      unitPrice: '24500',
      description: 'İki aşamalı onay senaryosu',
    })

    await openInbox(page)
    await selectPersona(page, /Zeynep Kaya/)
    checkTrue('S6 finance cannot bypass manager approval', !(await inboxRowVisible(page, 'S2 Yüksek Tutar')))
    await selectPersona(page, /Elif Şahin/)
    checkTrue('S2 manager receives high-value request first', await inboxRowVisible(page, 'S2 Yüksek Tutar'))
    await approveRequest(page, 'S2 Yüksek Tutar', 'Yönetici onayı tamam.')

    let state = await domainState(page)
    let request = requestByProduct(state, 'S2 Yüksek Tutar')
    let execution = executionForRequest(state, request)
    check('S2 high-value remains in progress after manager', request.status, 'in-progress')
    check('S2 execution parks at finance', execution.currentNodeId, 'n-approval-finance')
    checkTrue('S6 manager cannot perform finance decision', !(await inboxRowVisible(page, 'S2 Yüksek Tutar')))

    await selectPersona(page, /Zeynep Kaya/)
    checkTrue('S2 finance receives handed-off request', await inboxRowVisible(page, 'S2 Yüksek Tutar'))
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('h1:has-text("Onaylar")')
    checkTrue('S7 finance handoff survives refresh', await inboxRowVisible(page, 'S2 Yüksek Tutar'))
    await approveRequest(page, 'S2 Yüksek Tutar', 'Finans onayı verildi.')

    state = await domainState(page)
    request = requestByProduct(state, 'S2 Yüksek Tutar')
    execution = executionForRequest(state, request)
    const events = eventsForExecution(state, execution)
    check('S2 high-value completes after both approvals', [request.status, execution.status], ['approved', 'approved'])
    check(
      'S2 sequential approval actors',
      events.filter((event) => event.type === 'approved').map((event) => event.actor),
      ['Elif Şahin', 'Zeynep Kaya'],
    )
  } finally {
    await closePage(page)
  }
}

async function scenarioManagerRejection() {
  const page = await scenarioPage('S3 manager rejection')
  try {
    await createRequest(page, {
      product: 'S3 Reddedilen',
      quantity: 1,
      unitPrice: '4200',
    })
    await selectPersona(page, /Elif Şahin/)
    await openInbox(page)
    await inboxRow(page, 'S3 Reddedilen').click()
    await page.getByRole('button', { name: 'Reddet' }).click()
    checkTrue(
      'S3 blank rejection blocked inline',
      await page.locator('#decision-comment-error').isVisible(),
    )
    const midState = await domainState(page)
    const midRequest = requestByProduct(midState, 'S3 Reddedilen')
    check('S3 blank rejection leaves request pending', midRequest.status, 'in-progress')
    checkTrue(
      'S3 blank rejection records no event',
      !eventsForExecution(midState, executionForRequest(midState, midRequest)).some(
        (event) => event.type === 'rejected',
      ),
    )
    await rejectRequest(page, 'S3 Reddedilen', 'Bütçe aşımı nedeniyle reddedildi.')

    const state = await domainState(page)
    const request = requestByProduct(state, 'S3 Reddedilen')
    const execution = executionForRequest(state, request)
    const events = eventsForExecution(state, execution)
    const rejection = events.find((event) => event.type === 'rejected')
    check('S3 manager rejection is terminal', [request.status, execution.status], ['rejected', 'rejected'])
    checkTrue(
      'S3 rejection comment and actor preserved',
      rejection?.actor === 'Elif Şahin' && rejection?.data?.comment === 'Bütçe aşımı nedeniyle reddedildi.',
      JSON.stringify(rejection),
    )
    checkTrue('S3 rejected request leaves manager inbox', !(await inboxRowVisible(page, 'S3 Reddedilen')))
    await selectPersona(page, /Zeynep Kaya/)
    checkTrue('S3 rejected request never reaches finance', !(await inboxRowVisible(page, 'S3 Reddedilen')))
  } finally {
    await closePage(page)
  }
}

async function scenarioFinanceRejection() {
  const page = await scenarioPage('S4 finance rejection')
  try {
    await createRequest(page, {
      product: 'S4 Finans Reddi',
      quantity: 1,
      unitPrice: '18000',
    })
    await selectPersona(page, /Elif Şahin/)
    await approveRequest(page, 'S4 Finans Reddi', 'Yönetici uygun buldu.')
    await selectPersona(page, /Zeynep Kaya/)
    await rejectRequest(page, 'S4 Finans Reddi', 'Finans kontrolünde reddedildi.')

    const state = await domainState(page)
    const request = requestByProduct(state, 'S4 Finans Reddi')
    const execution = executionForRequest(state, request)
    const events = eventsForExecution(state, execution)
    check('S4 finance rejection is terminal', [request.status, execution.status], ['rejected', 'rejected'])
    check(
      'S4 timeline contains both manager and finance decisions',
      events.filter((event) => event.type === 'approved' || event.type === 'rejected').map((event) => [event.type, event.actor]),
      [
        ['approved', 'Elif Şahin'],
        ['rejected', 'Zeynep Kaya'],
      ],
    )
    checkTrue('S4 finance rejection comment preserved', events.some((event) => event.data?.comment === 'Finans kontrolünde reddedildi.'))
    checkTrue('S4 rejected request leaves finance inbox', !(await inboxRowVisible(page, 'S4 Finans Reddi')))
  } finally {
    await closePage(page)
  }
}

async function scenarioMonetaryBoundaries() {
  const page = await scenarioPage('S5 monetary boundaries')
  try {
    const cases = [
      ['S5 Alt Sınır', '9999.99', 'n-approval-manager-low'],
      ['S5 Eşik', '10000', 'n-approval-manager'],
      ['S5 Üst Sınır', '10000.01', 'n-approval-manager'],
    ]
    for (const [product, amount, expectedNode] of cases) {
      await createRequest(page, { product, quantity: 1, unitPrice: amount })
      const state = await domainState(page)
      const request = requestByProduct(state, product)
      const execution = executionForRequest(state, request)
      check(`S5 ${amount} exact stored total`, Math.round(request.formData.total * 100), Math.round(Number(amount) * 100))
      check(`S5 ${amount} routes to expected approval`, execution.currentNodeId, expectedNode)
    }
  } finally {
    await closePage(page)
  }
}

async function scenarioWorkflowEditingAndSnapshots() {
  const page = await scenarioPage('S8/S9 workflow editing')
  try {
    const original = await createRequest(page, {
      product: 'S9 Önceki Talep',
      quantity: 1,
      unitPrice: '750',
    })

    await openDesigner(page)
    await page.locator('.react-flow__node[data-id="n-condition"]').click()
    await page.waitForSelector('.workflow-node-inspector')
    await page.getByLabel('Değer').fill('500')
    await page.getByRole('button', { name: 'Uygula' }).click()
    await page.waitForFunction(
      (key) => {
        const raw = localStorage.getItem(key)
        if (!raw) return false
        const workflow = JSON.parse(raw).state.workflows[0]
        return workflow.nodes.find((node) => node.id === 'n-condition')?.config.rule.value === 500
      },
      STORAGE_KEY,
    )
    const savedRuleValue = await page.evaluate((key) => {
      const raw = localStorage.getItem(key)
      return raw
        ? JSON.parse(raw).state.workflows[0].nodes.find((node) => node.id === 'n-condition')?.config.rule.value
        : null
    }, STORAGE_KEY)
    check('S8 condition edit saved through designer', savedRuleValue, 500)

    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.react-flow__node')
    let state = await domainState(page)
    check(
      'S8 edited workflow survives reload',
      state.workflows[0].nodes.find((node) => node.id === 'n-condition')?.config.rule.value,
      500,
    )

    await createRequest(page, {
      product: 'S9 Yeni Talep',
      quantity: 1,
      unitPrice: '750',
    })
    state = await domainState(page)
    const originalExecution = executionForRequest(state, requestByProduct(state, 'S9 Önceki Talep'))
    const replacementExecution = executionForRequest(state, requestByProduct(state, 'S9 Yeni Talep'))
    check('S9 original execution keeps original route', originalExecution.currentNodeId, 'n-approval-manager-low')
    check(
      'S9 original snapshot keeps original threshold',
      originalExecution.workflowSnapshot.nodes.find((node) => node.id === 'n-condition')?.config.rule.value,
      10000,
    )
    check('S8/S9 new request uses edited high route', replacementExecution.currentNodeId, 'n-approval-manager')
    check(
      'S9 new snapshot uses edited threshold',
      replacementExecution.workflowSnapshot.nodes.find((node) => node.id === 'n-condition')?.config.rule.value,
      500,
    )
    checkTrue('S9 original request unchanged after edit', state.requests.find((request) => request.id === original.id)?.status === 'in-progress')
  } finally {
    await closePage(page)
  }
}

async function scenarioInvalidWorkflow() {
  const page = await scenarioPage('S10 invalid workflow')
  try {
    await openDesigner(page)
    await deleteNode(page, 'n-end')
    const validation = await page.evaluate(() => ({
      issueCount: document.querySelectorAll('.workflow-validation-issue').length,
      countText: document.querySelector('.workflow-validation-count')?.textContent?.trim(),
      invalidNodes: document.querySelectorAll('.is-invalid').length,
    }))
    checkTrue('S10 deleting End surfaces validation feedback', validation.issueCount > 0 && validation.invalidNodes > 0, JSON.stringify(validation))

    const submitButton = await fillInvalidRequest(page, 'S10 Geçersiz Akış')
    checkTrue('S10 invalid workflow disables submit action', await submitButton.isDisabled())
    const submit = await page.evaluate(() => ({
      alert: document.querySelector('[role="alert"]')?.textContent?.trim(),
      items: [...document.querySelectorAll('.workflow-submit-validation-issue')].map((el) => el.textContent.trim()),
      requests: JSON.parse(localStorage.getItem('istraflow:state:v1')).state.requests.length,
    }))
    checkTrue('S10 submission blocked with human-readable errors', submit.alert?.includes('Akış geçersiz') ?? false, submit.alert)
    checkTrue('S10 validation list rendered', submit.items.length > 0, JSON.stringify(submit.items))
    check('S10 invalid submission creates no request', submit.requests, 0)
  } finally {
    await closePage(page)
  }
}

async function scenarioFailureHandling() {
  const page = await scenarioPage('S11 failure handling')
  try {
    await page.evaluate((key) => localStorage.setItem(key, '{broken-json'), STORAGE_KEY)
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.react-flow__node')
    let state = await domainState(page)
    check('S11 malformed persistence reseeds safely', state.workflows[0].nodes.length, 7)

    await deleteNode(page, 'n-approval-manager-low')
    checkTrue(
      'S11 missing fallback remains a warning rather than blocking submission',
      await page.getByText(/otherwise fallback/).first().isVisible(),
    )
    await createRequest(page, {
      product: 'S11 Hatalı Yürütme',
      quantity: 1,
      unitPrice: '750',
    })

    state = await domainState(page)
    const request = requestByProduct(state, 'S11 Hatalı Yürütme')
    const execution = executionForRequest(state, request)
    const events = eventsForExecution(state, execution)
    const failure = events.find((event) => event.type === 'failed')
    check('S11 unmatched condition fails execution', [request.status, execution.status], ['failed', 'failed'])
    check(
      'S11 failure history reason',
      failure?.data?.error,
      'Koşulun eşleşen ve varsayılan dalı yok',
    )
    check('S11 failure parks at condition', execution.currentNodeId, 'n-condition')

    await openRequestDetail(page, 'S11 Hatalı Yürütme')
    checkTrue('S11 timeline displays failure', await page.getByText('Süreç hatası', { exact: true }).isVisible())
    await openInbox(page)
    checkTrue('S11 failed request cannot receive requester decision', !(await inboxRowVisible(page, 'S11 Hatalı Yürütme')))
    await selectPersona(page, /Elif Şahin/)
    checkTrue('S11 failed request cannot receive manager decision', !(await inboxRowVisible(page, 'S11 Hatalı Yürütme')))
    await selectPersona(page, /Zeynep Kaya/)
    checkTrue('S11 failed request cannot receive finance decision', !(await inboxRowVisible(page, 'S11 Hatalı Yürütme')))
  } finally {
    await closePage(page)
  }
}

async function scenarioDuplicateActions() {
  const page = await scenarioPage('S12 duplicate actions')
  try {
    await createRequest(page, {
      product: 'S12 Tekrar Gönderim',
      quantity: 1,
      unitPrice: '750',
      doubleSubmit: true,
    })
    let state = await domainState(page)
    check(
      'S12 repeated submission creates one request',
      state.requests.filter((request) => request.formData.product === 'S12 Tekrar Gönderim').length,
      1,
    )

    await selectPersona(page, /Elif Şahin/)
    const executionId = await approveRequest(page, 'S12 Tekrar Gönderim', 'Tekrar testi.', { double: true })
    await page.waitForTimeout(250)
    state = await domainState(page)
    const events = state.historyEvents.filter((event) => event.executionId === executionId && event.type === 'approved')
    const request = requestByProduct(state, 'S12 Tekrar Gönderim')
    check('S12 repeated approval records one decision', events.length, 1)
    check('S12 repeated approval leaves one completed request', request.status, 'approved')
  } finally {
    await closePage(page)
  }
}

await scenarioLowValue()
await scenarioHighValue()
await scenarioManagerRejection()
await scenarioFinanceRejection()
await scenarioMonetaryBoundaries()
await scenarioWorkflowEditingAndSnapshots()
await scenarioInvalidWorkflow()
await scenarioFailureHandling()
await scenarioDuplicateActions()

await browser.close()

const failed = results.filter((result) => !result.pass)
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results, consoleErrors }, null, 2))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
