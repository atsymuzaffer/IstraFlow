// Requests view verification: New Request flow + list + persistence.
// Usage: node scripts/verify-requests.mjs [baseUrl]
// Requires the dev server; uses system Chrome/Edge via playwright-core.

import { launchSystemBrowser } from './browser.mjs'

const BASE = process.argv[2] ?? 'http://localhost:5173'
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

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`console: ${m.text()}`)
})

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForSelector('h1')

// Fresh state for a deterministic run.
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1')

// --- Requests view: empty state -------------------------------------------
await page.getByRole('button', { name: 'Talepler' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
checkTrue(
  'empty state visible',
  await page.getByText('Henüz talep yok; ilk talebinizi Yeni Talep ile oluşturun.').isVisible(),
)

// --- New Request: workflow pick --------------------------------------------
await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
await page.waitForSelector('text=Talebinize uygun iş akışını seçin.')
checkTrue(
  'workflow option listed',
  await page.getByRole('radio', { name: /Satın Alma Onay Akışı/ }).isVisible(),
)
await page.getByRole('button', { name: 'Devam et' }).click()

// --- Form: required validation blocks submit -------------------------------
await page.getByRole('button', { name: 'Talebi Oluştur' }).click()
const errorCount = await page.locator('p.text-\\(--rejected\\)').count()
checkTrue('required errors shown', errorCount >= 3, `${errorCount} errors`)
checkTrue(
  'no request created on invalid submit',
  (await page.evaluate(() => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw ? JSON.parse(raw).state.requests.length : 0
  })) === 0,
)

// --- Fill the form ----------------------------------------------------------
await page.locator('#field-product').fill('Monitör')

// Total is a read-only computed field — empty before operands, then live.
checkTrue(
  'total field is read-only',
  (await page.locator('#field-total').getAttribute('readonly')) !== null,
)
checkTrue(
  'total empty before operands',
  (await page.locator('#field-total').inputValue()) === '',
)
await page.locator('#field-quantity').fill('2')
await page.locator('#field-unitPrice').fill('5000')
checkTrue(
  'total auto-computed live',
  (await page.locator('#field-total').inputValue()) === '10.000,00 ₺',
  await page.locator('#field-total').inputValue(),
)
// Recalculates immediately when an operand changes.
await page.locator('#field-quantity').fill('3')
checkTrue(
  'total recalculates on operand change',
  (await page.locator('#field-total').inputValue()) === '15.000,00 ₺',
)
await page.locator('#field-quantity').fill('2')
await page.locator('#field-description').fill('Depo için ekran alımı')

await page.getByRole('button', { name: 'Talebi Oluştur' }).click()
await page.waitForSelector('text=Talebiniz oluşturuldu')
checkTrue(
  'success feedback',
  await page.getByText('Monitör').first().isVisible(),
)

await page.getByRole('button', { name: 'Talep listesine dön' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
await page.waitForSelector('text=Monitör')

// --- List row + badge --------------------------------------------------------
const row = page.locator('button', { hasText: 'Monitör' }).first()
checkTrue('request row visible', await row.isVisible())
checkTrue(
  'in-progress badge',
  await row.getByText('Devam ediyor').isVisible(),
)
checkTrue(
  'compact amount',
  await row.getByText('₺10.000').isVisible(),
)

// Detail surface shows the selected request and its real execution history.
checkTrue(
  'detail history visible',
  await page.getByRole('heading', { name: 'İşlem geçmişi' }).isVisible(),
)
checkTrue(
  'detail current position visible',
  await page.getByText('Yönetici Onayı').first().isVisible(),
)
checkTrue(
  'detail shows submitter',
  await page
    .locator(
      "xpath=//span[contains(.,'Talep #')]/parent::div/span[contains(.,'Mert Aydın')]",
    )
    .isVisible(),
)

// --- Persistence across refresh ----------------------------------------------
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Talepler")')
checkTrue(
  'request survives refresh',
  await page.locator('button', { hasText: 'Monitör' }).first().isVisible(),
)
const persisted = await page.evaluate(() => {
  const raw = localStorage.getItem('istraflow:state:v1')
  if (!raw) return null
  const state = JSON.parse(raw).state
  return {
    requests: state.requests.length,
    executions: state.executions.length,
    events: state.historyEvents.length,
    execStatus: state.executions[0]?.status,
    currentNode: state.executions[0]?.currentNodeId,
  }
})
check('persisted domain counts', persisted && [persisted.requests, persisted.executions, persisted.events], [1, 1, 5])
check('persisted execution parked at manager approval', persisted?.currentNode, 'n-approval-manager')

// --- Second request: low value routes to Manager-only path -------------------
await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
await page.getByRole('button', { name: 'Devam et' }).click()
await page.locator('#field-product').fill('Klavye')
await page.locator('#field-quantity').fill('1')
await page.locator('#field-unitPrice').fill('750')
await page.getByRole('button', { name: 'Talebi Oluştur' }).click()
await page.waitForSelector('text=Talebiniz oluşturuldu')
await page.getByRole('button', { name: 'Talep listesine dön' }).click()
await page.waitForSelector('text=Klavye')

const rows = await page.locator('button', { hasText: '₺' }).count()
check('two requests listed', rows, 2)

// --- <1024px list → detail navigation ----------------------------------------
await page.setViewportSize({ width: 390, height: 700 })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Talepler")')
const mobileBack = page.getByRole('button', { name: 'Taleplere dön' })
if (await mobileBack.isVisible().catch(() => false)) await mobileBack.click()
await page.getByRole('region', { name: 'Talep listesi' }).waitFor()
const mobileFilters = await page.evaluate(() => {
  const group = document.querySelector('[role="group"][aria-label="Durum filtresi"]')
  const buttons = [...(group?.querySelectorAll('button') ?? [])]
  const heights = buttons.map((button) => Math.round(button.getBoundingClientRect().height))
  const lineCounts = buttons.map((button) => {
    const range = document.createRange()
    range.selectNodeContents(button)
    return range.getClientRects().length
  })
  return {
    heights,
    lineCounts,
    uniformHeight: new Set(heights).size === 1,
    singleLineLabels: lineCounts.every((count) => count === 1),
    touchHeight: heights.every((height) => height >= 32),
    fitsWidth: group ? group.scrollWidth <= group.clientWidth + 1 : false,
  }
})
checkTrue(
  'mobile status filters stay readable',
  mobileFilters.uniformHeight && mobileFilters.singleLineLabels && mobileFilters.touchHeight && mobileFilters.fitsWidth,
  JSON.stringify(mobileFilters),
)
await page.locator('button', { hasText: 'Klavye' }).first().click()
checkTrue(
  'mobile request detail opens after row selection',
  await page.getByRole('heading', { name: 'Klavye', exact: true }).isVisible(),
)
checkTrue('mobile request back action visible', await mobileBack.isVisible())
checkTrue(
  'mobile request list hides while detail is open',
  !(await page.getByRole('region', { name: 'Talep listesi' }).isVisible()),
)
await mobileBack.click()
checkTrue(
  'mobile request list returns from detail',
  await page.getByRole('region', { name: 'Talep listesi' }).isVisible(),
)
checkTrue(
  'mobile request detail hides after back',
  !(await page.getByRole('region', { name: 'Talep ayrıntısı' }).isVisible()),
)
await page.setViewportSize({ width: 1440, height: 900 })

// --- Status filtering never destroys an explicit selection -------------------
// Give the two requests distinct statuses, then select the older one
// explicitly: filtering it out must not overwrite the stored selection.
await page.evaluate(() => {
  const key = 'istraflow:state:v1'
  const payload = JSON.parse(localStorage.getItem(key))
  const keyboard = payload.state.requests.find((r) => r.formData.product === 'Klavye')
  keyboard.status = 'approved'
  const execution = payload.state.executions.find((e) => e.requestId === keyboard.id)
  if (execution) execution.status = 'approved'
  localStorage.setItem(key, JSON.stringify(payload))
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('h1:has-text("Talepler")')

await page.locator('button', { hasText: 'Monitör' }).first().click()
await page.getByRole('heading', { name: 'Monitör', exact: true }).waitFor()

const filterGroup = page.locator('[role="group"][aria-label="Durum filtresi"]')
await filterGroup.getByRole('button', { name: 'Onaylandı' }).click()
checkTrue(
  'approved filter hides the in-progress selection',
  !(await page.locator('button', { hasText: 'Monitör' }).first().isVisible().catch(() => false)),
)
checkTrue(
  'approved filter still lists approved rows',
  await page.locator('button', { hasText: 'Klavye' }).first().isVisible(),
)
await filterGroup.getByRole('button', { name: 'Tümü' }).click()
checkTrue(
  'explicit selection survives status filtering',
  await page.getByRole('heading', { name: 'Monitör', exact: true }).isVisible(),
)

await browser.close()

const failed = results.filter((r) => !r.pass)
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results, consoleErrors }, null, 2))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
