// Inbox verification: persona-filtered pending approvals, decisions,
// sequential routing, persistence, and screenshots.
// Usage: node scripts/verify-inbox.mjs [baseUrl] [outDir]
// Requires the dev server; uses system Chrome/Edge via playwright-core.

import { mkdirSync } from 'node:fs'
import { launchSystemBrowser } from './browser.mjs'

const BASE = process.argv[2] ?? 'http://localhost:5173'
const OUT = process.argv[3] ?? 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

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

const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`console: ${m.text()}`)
})

async function selectPersona(namePattern) {
  await page.getByLabel('Demo personaları değiştir').click()
  await page.getByRole('option', { name: namePattern }).click()
}

async function createRequest(product, quantity, unitPrice, description = '') {
  await page.getByRole('button', { name: 'Talepler', exact: true }).click()
  await page.waitForSelector('h1:has-text("Talepler")')
  await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
  await page.getByRole('button', { name: 'Devam et' }).click()
  await page.locator('#field-product').fill(product)
  await page.locator('#field-quantity').fill(String(quantity))
  await page.locator('#field-unitPrice').fill(String(unitPrice))
  if (description) await page.locator('#field-description').fill(description)
  await page.getByRole('button', { name: 'Talebi Oluştur' }).click()
  await page.waitForSelector('text=Talebiniz oluşturuldu')
  await page.getByRole('button', { name: 'Talep listesine dön' }).click()
  await page.waitForSelector(`text=${product}`)
}

async function openInbox() {
  await page.getByRole('button', { name: 'Onaylar', exact: true }).click()
  await page.waitForSelector('h1:has-text("Onaylar")')
}

async function inboxBadgeCount() {
  const text = await page
    .getByRole('button', { name: 'Onaylar', exact: true })
    .textContent()
  const match = text?.match(/\d+/)
  return match ? Number(match[0]) : 0
}

async function domainState() {
  return page.evaluate(() => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw ? JSON.parse(raw).state : null
  })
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

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForSelector('h1')
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1')

// --- Low-value golden path --------------------------------------------------
await createRequest('Klavye', 1, 750, 'Operasyon ekibi için yedek klavye')
// A second pending request makes the cross-view selection assertion meaningful:
// without correct wiring Requests would fall back to this newer row instead.
await createRequest('Mouse', 1, 250)
await openInbox()

checkTrue(
  'requester inbox is empty',
  await page.getByText('Talep Sahibi rolünüz için onay bekleyen talep yok; talepleri görüntüleyerek süreç durumunu kontrol edin.').isVisible(),
)
await page.screenshot({ path: `${OUT}/inbox-empty.png` })

await selectPersona(/Elif Şahin/)
await page.waitForSelector('text=Klavye')
checkTrue('manager sees low-value approval', await page.getByText('Klavye').first().isVisible())
check('nav pending count is visible', await inboxBadgeCount(), 2)
checkTrue(
  'approval detail shows form data',
  await page.getByText('Operasyon ekibi için yedek klavye').isVisible(),
)
checkTrue(
  'approval detail shows current position',
  await page.getByText('Yönetici Onayı').first().isVisible(),
)
checkTrue(
  'approval detail shows pending status',
  await page.getByText(/onayı bekliyor/i).first().isVisible(),
)

await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Onaylar")')
checkTrue(
  'pending approval survives refresh',
  await page.getByText('Klavye').first().isVisible(),
)
await page.screenshot({ path: `${OUT}/inbox-manager-detail.png` })

await page.getByRole('button', { name: 'Taleplerde aç' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
check(
  'request navigation selects target row',
  await page
    .locator('button[aria-current="true"]')
    .filter({ hasText: 'Klavye' })
    .count(),
  1,
)
checkTrue(
  'request navigation shows target detail',
  await page.getByRole('heading', { name: 'Klavye', exact: true }).isVisible(),
)
await openInbox()

await page.getByLabel('Karar açıklaması').fill('Bütçe uygun.')
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
await page.waitForSelector('text=Onay kaydedildi')
await page.screenshot({ path: `${OUT}/inbox-decision-toast.png` })
check(
  'approved item leaves manager queue',
  await page.locator('button').filter({ hasText: 'Klavye' }).count(),
  0,
)
check('nav pending count decreases after decision', await inboxBadgeCount(), 1)

// Clear the second low-value item so the sequential scenarios start from an
// empty Manager queue. This also exercises selection fallback to the next item.
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
await page.getByText(/onay bekleyen talep yok/).first().waitFor()
checkTrue(
  'manager inbox empty after queue is cleared',
  await page.getByText(/onay bekleyen talep yok/).first().isVisible(),
)
check('nav pending count clears with queue', await inboxBadgeCount(), 0)

let state = await domainState()
let request = requestByProduct(state, 'Klavye')
let execution = executionForRequest(state, request)
let events = eventsForExecution(state, execution)
let approvedEvent = events.find((event) => event.type === 'approved')
check('low request approved', request.status, 'approved')
check('low execution completed', execution.status, 'approved')
checkTrue(
  'approval event has manager actor and comment',
  approvedEvent?.actor === 'Elif Şahin' && approvedEvent?.data?.comment === 'Bütçe uygun.',
  JSON.stringify(approvedEvent),
)

// --- High-value sequential Manager → Finance path ----------------------------
await selectPersona(/Mert Aydın/)
await createRequest('Sunucu', 2, 6000, 'Yedekleme sunucusu yenileme')
await openInbox()
await selectPersona(/Elif Şahin/)
await page.waitForSelector('text=Sunucu')
await page.getByLabel('Karar açıklaması').fill('Yönetici onayı tamam.')
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
const handoffToast = page.getByText('Sıradaki onay')
await handoffToast.waitFor()
// Let the handoff toast finish so the Finance detail screenshot stays clean.
await handoffToast.waitFor({ state: 'hidden', timeout: 6000 })
checkTrue(
  'manager inbox clear after handoff',
  await page.getByText(/onay bekleyen talep yok/).first().isVisible(),
)

state = await domainState()
request = requestByProduct(state, 'Sunucu')
execution = executionForRequest(state, request)
check('high execution parked at finance', execution.currentNodeId, 'n-approval-finance')
check('high request still in progress', request.status, 'in-progress')

await selectPersona(/Zeynep Kaya/)
await page.waitForSelector('text=Sunucu')
checkTrue('finance manager sees handed-off approval', await page.getByText('Sunucu').first().isVisible())
checkTrue(
  'finance detail shows finance position',
  await page.getByText('Finans Onayı').first().isVisible(),
)
checkTrue(
  'previous manager decision visible',
  await page.getByText(/Yönetici onayı tamam/).isVisible(),
)
await page.screenshot({ path: `${OUT}/inbox-finance-detail.png` })

await selectPersona(/Elif Şahin/)
checkTrue(
  'manager no longer sees finance pending item',
  await page.getByText(/onay bekleyen talep yok/).first().isVisible(),
)
await selectPersona(/Zeynep Kaya/)
await page.waitForSelector('text=Sunucu')
await page.getByLabel('Karar açıklaması').fill('Finans onayı verildi.')
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
await page.waitForSelector('text=Talep onaylandı')

state = await domainState()
request = requestByProduct(state, 'Sunucu')
execution = executionForRequest(state, request)
events = eventsForExecution(state, execution)
const approvedActors = events.filter((event) => event.type === 'approved').map((event) => event.actor)
check('high request approved after both approvals', request.status, 'approved')
check('sequential approval actors', approvedActors, ['Elif Şahin', 'Zeynep Kaya'])

// --- Rejection path -----------------------------------------------------------
await selectPersona(/Mert Aydın/)
await createRequest('Monitör', 1, 800)
await openInbox()
await selectPersona(/Elif Şahin/)
await page.waitForSelector('text=Monitör')

// --- <1024px list → detail navigation ----------------------------------------
await page.setViewportSize({ width: 900, height: 700 })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Onaylar")')
const mobileInboxBack = page.getByRole('button', { name: 'Onaylara dön' })
if (await mobileInboxBack.isVisible().catch(() => false)) await mobileInboxBack.click()
await page.locator('button', { hasText: 'Monitör' }).first().click()
checkTrue(
  'mobile approval detail opens after row selection',
  await page.getByRole('heading', { name: 'Monitör', exact: true }).isVisible(),
)
checkTrue('mobile approval back action visible', await mobileInboxBack.isVisible())
checkTrue(
  'mobile approval list hides while detail is open',
  !(await page.getByRole('region', { name: 'Onay listesi' }).isVisible()),
)
await mobileInboxBack.click()
checkTrue(
  'mobile approval list returns from detail',
  await page.getByRole('region', { name: 'Onay listesi' }).isVisible(),
)
checkTrue(
  'mobile approval detail hides after back',
  !(await page.getByRole('region', { name: 'Onay ayrıntısı' }).isVisible()),
)
await page.setViewportSize({ width: 1440, height: 900 })
await page.locator('button', { hasText: 'Monitör' }).first().click()

await page.screenshot({ path: `${OUT}/inbox-reject-detail.png` })

// --- Rejection requires a non-blank comment ----------------------------------
await page.getByRole('button', { name: 'Reddet' }).click()
checkTrue(
  'blank rejection surfaces inline error',
  await page.locator('#decision-comment-error').isVisible(),
)
check(
  'blank rejection inline error copy',
  (await page.locator('#decision-comment-error').textContent())?.trim(),
  'Reddetme açıklaması zorunludur.',
)
checkTrue(
  'blank rejection marks textarea invalid',
  (await page.getByLabel('Karar açıklaması').getAttribute('aria-invalid')) === 'true',
)
await page.screenshot({ path: `${OUT}/inbox-reject-comment-required.png` })
state = await domainState()
check(
  'blank rejection dispatches no decision',
  requestByProduct(state, 'Monitör').status,
  'in-progress',
)

await page.getByLabel('Karar açıklaması').fill('   ')
await page.getByRole('button', { name: 'Reddet' }).click()
checkTrue(
  'whitespace-only rejection stays blocked',
  await page.locator('#decision-comment-error').isVisible(),
)
state = await domainState()
check(
  'whitespace-only rejection commits nothing',
  requestByProduct(state, 'Monitör').status,
  'in-progress',
)

await page.getByLabel('Karar açıklaması').fill('Bütçe aşımı nedeniyle reddedildi.')
checkTrue(
  'inline error clears once typing resumes',
  !(await page.locator('#decision-comment-error').isVisible()),
)
await page.getByRole('button', { name: 'Reddet' }).click()
await page.waitForSelector('text=Red kararı kaydedildi')
checkTrue(
  'rejected item leaves inbox',
  await page.getByText(/onay bekleyen talep yok/).first().isVisible(),
)

state = await domainState()
request = requestByProduct(state, 'Monitör')
execution = executionForRequest(state, request)
events = eventsForExecution(state, execution)
const rejectedEvent = events.find((event) => event.type === 'rejected')
check('rejected request status', request.status, 'rejected')
check('rejected execution status', execution.status, 'rejected')
checkTrue(
  'rejection event has actor and comment',
  rejectedEvent?.actor === 'Elif Şahin' &&
    rejectedEvent?.data?.comment === 'Bütçe aşımı nedeniyle reddedildi.',
  JSON.stringify(rejectedEvent),
)

await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Onaylar")')
checkTrue(
  'rejected item stays out of inbox after refresh',
  await page.getByText(/onay bekleyen talep yok/).first().isVisible(),
)

// --- Approval followed by a downstream failure -------------------------------
// In-flight executions follow their frozen snapshot, so an honest failure
// after a decision requires a warning-only topology: an Approval upstream of
// a Condition without a fallback. The low-value request clears the approval,
// then fails at the condition — the toast must not claim success.
await page.evaluate(() => {
  const key = 'istraflow:state:v1'
  const payload = JSON.parse(localStorage.getItem(key))
  const workflow = payload.state.workflows[0]
  const keepNodes = ['n-start', 'n-form', 'n-approval-manager', 'n-condition', 'n-end']
  payload.state.workflows[0] = {
    ...workflow,
    nodes: workflow.nodes.filter((node) => keepNodes.includes(node.id)),
    edges: [
      { id: 'e-start-form', sourceNodeId: 'n-start', targetNodeId: 'n-form' },
      { id: 'e-form-manager', sourceNodeId: 'n-form', targetNodeId: 'n-approval-manager' },
      { id: 'e-manager-condition', sourceNodeId: 'n-approval-manager', targetNodeId: 'n-condition' },
      { id: 'e-condition-end', sourceNodeId: 'n-condition', targetNodeId: 'n-end', label: 'match' },
    ],
  }
  localStorage.setItem(key, JSON.stringify(payload))
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1')

await selectPersona(/Mert Aydın/)
await createRequest('Kesinti Testi', 1, 500)
await openInbox()
await selectPersona(/Elif Şahin/)
await page.waitForSelector('text=Kesinti Testi')
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
await page.waitForSelector('text=akış hata verdi')
checkTrue(
  'failed downstream approval toast is an honest error',
  await page.locator('[role="alert"]').getByText(/akış hata verdi/).isVisible(),
)
checkTrue(
  'failed downstream approval never claims success',
  !(await page.getByText('Talep onaylandı').isVisible().catch(() => false)),
)

state = await domainState()
request = requestByProduct(state, 'Kesinti Testi')
execution = executionForRequest(state, request)
check('downstream failure marks request failed', request.status, 'failed')
check('downstream failure marks execution failed', execution.status, 'failed')

await browser.close()

const failed = results.filter((r) => !r.pass)
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results, consoleErrors }, null, 2))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
