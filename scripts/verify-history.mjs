// Execution History verification: request detail read seam, timeline states,
// decision comments, conditional routing explanations, failure details,
// navigation, persistence, and screenshots.
// Usage: node scripts/verify-history.mjs [baseUrl] [outDir]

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

function watch(page, label) {
  page.on('pageerror', (e) => consoleErrors.push(`${label} pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`${label} console: ${m.text()}`)
  })
}

async function selectPersona(page, namePattern) {
  await page.getByLabel('Demo personaları değiştir').click()
  await page.getByRole('option', { name: namePattern }).click()
}

async function createRequest(page, product, quantity, unitPrice, description = '') {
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
  await page.waitForSelector(`h2:has-text("${product}")`)
}

async function openInbox(page) {
  await page.getByRole('button', { name: 'Onaylar', exact: true }).click()
  await page.waitForSelector('h1:has-text("Onaylar")')
}

async function openRequests(page) {
  await page.getByRole('button', { name: 'Talepler', exact: true }).click()
  await page.waitForSelector('h1:has-text("Talepler")')
}

async function timelineCount(page) {
  return page.locator('section[aria-labelledby="request-history"] ol li').count()
}

async function domainState(page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw ? JSON.parse(raw).state : null
  })
}

// --- In-progress and approved low-value request -----------------------------
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
watch(page, 'history')
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForSelector('h1')
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1')

await createRequest(page, 'Kablosuz klavye', 1, 5000, 'Operasyon ekibi için ekipman')

checkTrue('detail heading visible', await page.getByRole('heading', { name: 'Kablosuz klavye' }).isVisible())
checkTrue('form field label visible', await page.getByText('Ürün', { exact: true }).isVisible())
checkTrue('detail currency format', await page.getByText('5.000,00 ₺').first().isVisible())
checkTrue('submitter visible', await page.getByText('Mert Aydın').first().isVisible())
checkTrue('current approval visible', await page.getByText('Yönetici Onayı').first().isVisible())
checkTrue('snapshot semantics visible', await page.getByText(/Gönderim anındaki akışla yürütülüyor/).isVisible())
checkTrue('history section visible', await page.getByRole('heading', { name: 'İşlem geçmişi' }).isVisible())
check('initial timeline event count', await timelineCount(page), 5)
checkTrue('submission event visible', await page.getByText('Talep oluşturuldu').isVisible())
checkTrue('condition event visible', await page.getByText('Tutar Kontrolü değerlendirildi').isVisible())
checkTrue(
  'low-value routing explanation',
  await page.getByText(/koşulu sağlanmadı/).isVisible(),
)
checkTrue(
  'pending approval event visible',
  await page.getByText('Yönetici Onayı bekleniyor').isVisible(),
)
await page.screenshot({ path: `${OUT}/request-detail-in-progress.png` })
await page.locator('section[aria-labelledby="request-history"]').screenshot({ path: `${OUT}/execution-history-in-progress.png` })

// Inbox → request detail navigation selects the same request.
await selectPersona(page, /Elif Şahin/)
await openInbox(page)
await page.locator('button', { hasText: 'Kablosuz klavye' }).first().click()
await page.getByRole('button', { name: 'Taleplerde aç' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
checkTrue(
  'inbox navigation opens target detail',
  await page.getByRole('heading', { name: 'Kablosuz klavye' }).isVisible(),
)
await page.goBack({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Onaylar")')
checkTrue(
  'browser back restores inbox view',
  await page.getByRole('heading', { name: 'Onaylar', exact: true }).isVisible(),
)
await page.goForward({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Talepler")')
checkTrue(
  'browser forward restores request detail',
  await page.getByRole('heading', { name: 'Kablosuz klavye' }).isVisible(),
)

// Regression: Inbox selection is part of browser navigation state. With two
// pending approvals, Back must restore the second selected item rather than
// remounting the view and falling back to the first row.
await selectPersona(page, /Mert Aydın/)
await createRequest(page, 'Tükenmez kalem', 10, 25, 'İkinci bekleyen onay seçim doğrulaması')
await selectPersona(page, /Elif Şahin/)
await openInbox(page)
await page.locator('button', { hasText: 'Tükenmez kalem' }).first().click()
await page.getByRole('button', { name: 'Taleplerde aç' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
checkTrue(
  'second inbox item navigates to target detail',
  await page.getByRole('heading', { name: 'Tükenmez kalem' }).isVisible(),
)
await page.goBack({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Onaylar")')
checkTrue(
  'browser back restores selected inbox item',
  await page.getByRole('heading', { name: 'Tükenmez kalem' }).isVisible(),
)

// Return, approve as Manager, then verify the completed timeline.
await openInbox(page)
await page.locator('button', { hasText: 'Kablosuz klavye' }).first().click()
await page.getByLabel('Karar açıklaması').fill('Bütçe uygun, devam edilebilir.')
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
await page.waitForSelector('text=Onay kaydedildi')
await openRequests(page)
await page.locator('button', { hasText: 'Kablosuz klavye' }).first().click()
await page.waitForSelector('h2:has-text("Kablosuz klavye")')

checkTrue('approved status badge', await page.getByText('Onaylandı').first().isVisible())
check('approved timeline event count', await timelineCount(page), 8)
checkTrue('approval event visible', await page.getByText('Yönetici Onayı kararı: onaylandı').isVisible())
checkTrue('approval actor and role visible', await page.getByText('Elif Şahin (Yönetici)').isVisible())
checkTrue('approval comment visible', await page.getByText(/Bütçe uygun, devam edilebilir/).isVisible())
checkTrue('completion event visible', await page.getByText('Akış tamamlandı').isVisible())
await page.screenshot({ path: `${OUT}/request-detail-approved.png` })
await page.locator('section[aria-labelledby="request-history"]').screenshot({ path: `${OUT}/execution-history-approved.png` })

// --- High-value request approved by Manager then rejected by Finance --------
await selectPersona(page, /Mert Aydın/)
await createRequest(page, 'Laptop ve monitör seti', 1, 24500, 'Yeni ekip için ekipman alımı')
checkTrue(
  'high-value routing explanation',
  await page.getByText(/koşulu sağlandı/).isVisible(),
)

await selectPersona(page, /Elif Şahin/)
await openInbox(page)
await page.locator('button', { hasText: 'Laptop ve monitör seti' }).first().click()
await page.getByLabel('Karar açıklaması').fill('Yönetici onayı verildi.')
await page.getByRole('button', { name: 'Onayla', exact: true }).click()
await page.waitForSelector('text=Sıradaki onay')

await selectPersona(page, /Zeynep Kaya/)
await openInbox(page)
await page.locator('button', { hasText: 'Laptop ve monitör seti' }).first().click()
await page.getByLabel('Karar açıklaması').fill('Finans bütçesi bu dönem için uygun değil.')
await page.getByRole('button', { name: 'Reddet', exact: true }).click()
await page.waitForSelector('text=Red kararı kaydedildi')

await openRequests(page)
await page.locator('button', { hasText: 'Laptop ve monitör seti' }).first().click()
await page.waitForSelector('h2:has-text("Laptop ve monitör seti")')
checkTrue('rejected status badge', await page.getByText('Reddedildi').first().isVisible())
checkTrue('manager decision visible', await page.getByText(/Yönetici onayı verildi/).isVisible())
checkTrue('finance rejection visible', await page.getByText(/Finans bütçesi bu dönem için uygun değil/).isVisible())
checkTrue('rejection event visible', await page.getByText('Finans Onayı kararı: reddedildi').isVisible())
check(
  'rejected detail completion event count',
  await page.locator('section[aria-labelledby="request-history"]').getByText('Akış tamamlandı').count(),
  0,
)
await page.screenshot({ path: `${OUT}/request-detail-rejected.png` })
await page.locator('section[aria-labelledby="request-history"]').screenshot({ path: `${OUT}/execution-history-rejected.png` })

// Regression: a status filter owns the visible selection. When it hides the
// current row, the detail pane must move to the first visible row rather than
// showing a request absent from the list.
await page.getByRole('button', { name: 'Onaylandı', exact: true }).click()
await page.waitForSelector('h2:has-text("Kablosuz klavye")')
checkTrue(
  'approved filter synchronizes detail selection',
  await page.getByRole('heading', { name: 'Kablosuz klavye' }).isVisible(),
)
await page.getByRole('button', { name: 'Reddedildi', exact: true }).click()
await page.waitForSelector('h2:has-text("Laptop ve monitör seti")')
checkTrue(
  'rejected filter synchronizes detail selection',
  await page.getByRole('heading', { name: 'Laptop ve monitör seti' }).isVisible(),
)

// Refresh persistence: detail, status, and history survive identically.
const beforeRefresh = await timelineCount(page)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Talepler")')
await page.waitForSelector('h2:has-text("Laptop ve monitör seti")')
check('timeline survives refresh', await timelineCount(page), beforeRefresh)
checkTrue(
  'selected detail survives refresh',
  await page.getByRole('heading', { name: 'Laptop ve monitör seti' }).isVisible(),
)
checkTrue('rejection survives refresh', await page.getByText(/Finans bütçesi bu dönem/).isVisible())

const persisted = await domainState(page)
const rejectedRequest = persisted.requests.find(
  (request) => request.formData.product === 'Laptop ve monitör seti',
)
check('persisted rejected status', rejectedRequest?.status, 'rejected')
await page.close()

// --- Failed execution state ---------------------------------------------------
const failedPage = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
watch(failedPage, 'failed-history')
await failedPage.goto(BASE, { waitUntil: 'networkidle' })
await failedPage.waitForSelector('h1')
await failedPage.evaluate(() => localStorage.clear())
await failedPage.reload({ waitUntil: 'networkidle' })
await failedPage.waitForSelector('h1')

// Keep the graph warning-only but submittable by removing the fallback branch's
// low-value approval node; one labeled match branch remains, yet a non-match has
// nowhere valid to go.
await failedPage.evaluate(() => {
  const raw = localStorage.getItem('istraflow:state:v1')
  const envelope = JSON.parse(raw)
  const workflow = envelope.state.workflows[0]
  workflow.nodes = workflow.nodes.filter(
    (candidate) => candidate.id !== 'n-approval-manager-low',
  )
  workflow.edges = workflow.edges.filter(
    (candidate) =>
      candidate.sourceNodeId !== 'n-approval-manager-low' &&
      candidate.targetNodeId !== 'n-approval-manager-low',
  )
  localStorage.setItem('istraflow:state:v1', JSON.stringify(envelope))
})
await failedPage.reload({ waitUntil: 'networkidle' })
await failedPage.waitForSelector('h1')

await createRequest(failedPage, 'Test donanımı', 1, 500, 'Koşul hatası doğrulaması')
await failedPage.waitForSelector('h2:has-text("Test donanımı")')
checkTrue('failed status badge', await failedPage.getByText('Süreç Hatası').first().isVisible())
checkTrue('failed alert visible', await failedPage.getByText('Akış sistem hatasıyla durdu').isVisible())
checkTrue(
  'failure detail visible',
  await failedPage.getByText('Koşulun eşleşen ve varsayılan dalı yok').first().isVisible(),
)
checkTrue('failed timeline event visible', await failedPage.getByText('Süreç hatası').last().isVisible())
checkTrue('missing branch explanation visible', await failedPage.getByText('Uygun bir dal bulunamadı.').isVisible())
check(
  'failed condition does not claim a routed target',
  await failedPage.getByText('Akış Yönetici Onayı adımına yönlendi.').count(),
  0,
)
await failedPage.screenshot({ path: `${OUT}/request-detail-failed.png` })
await failedPage.locator('section[aria-labelledby="request-history"]').screenshot({ path: `${OUT}/execution-history-failed.png` })

const failedState = await domainState(failedPage)
check('persisted failed request status', failedState.requests[0]?.status, 'failed')
await failedPage.close()

await browser.close()

const failed = results.filter((r) => !r.pass)
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results, consoleErrors }, null, 2))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
