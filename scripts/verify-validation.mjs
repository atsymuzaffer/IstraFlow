// Workflow validation surfacing verification: designer panel, invalid node
// states, MiniMap presence, issue navigation and submission blocking.
// Usage: node scripts/verify-validation.mjs [baseUrl]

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

async function resetToSeed() {
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.react-flow__node')
  await page.waitForTimeout(250)
}

async function mutateWorkflow(kind) {
  await page.evaluate((mutationKind) => {
    const key = 'istraflow:state:v1'
    const raw = localStorage.getItem(key)
    if (!raw) throw new Error('domain state missing')
    const payload = JSON.parse(raw)
    const workflow = payload.state.workflows[0]
    if (mutationKind === 'missing-outgoing') {
      payload.state.workflows[0] = {
        ...workflow,
        edges: workflow.edges.filter((edge) => edge.id !== 'e-manager-low-end'),
      }
    } else if (mutationKind === 'missing-fallback') {
      payload.state.workflows[0] = {
        ...workflow,
        nodes: workflow.nodes.filter((node) => node.id !== 'n-approval-manager-low'),
        edges: workflow.edges.filter(
          (edge) => edge.id !== 'e-condition-manager-low' && edge.id !== 'e-manager-low-end',
        ),
      }
    } else {
      throw new Error(`unknown mutation: ${mutationKind}`)
    }
    localStorage.setItem(key, JSON.stringify(payload))
  }, kind)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.react-flow__node')
  await page.waitForTimeout(250)
}

await page.goto(BASE, { waitUntil: 'networkidle' })
await resetToSeed()

// --- Valid workflow state ---------------------------------------------------
const valid = await page.evaluate(() => {
  const rect = (el) => {
    const r = el?.getBoundingClientRect()
    return r
      ? { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
      : null
  }
  const canvas = rect(document.querySelector('.workflow-designer-canvas'))
  const panel = rect(document.querySelector('.workflow-validation-panel'))
  const minimap = rect(document.querySelector('.workflow-minimap'))
  return {
    title: document.querySelector('.workflow-validation-title')?.textContent?.trim(),
    validText: document.querySelector('.workflow-validation-valid')?.textContent?.trim(),
    issueCount: document.querySelectorAll('.workflow-validation-issue').length,
    invalidNodes: document.querySelectorAll('.is-invalid').length,
    warningNodes: document.querySelectorAll('.is-warning').length,
    minimapVisible: !!minimap && minimap.width > 80 && minimap.height > 60,
    minimapBottomRight:
      !!canvas &&
      !!minimap &&
      canvas.right - minimap.right < 32 &&
      canvas.bottom - minimap.bottom < 48,
    panelInsideCanvas:
      !!canvas &&
      !!panel &&
      panel.x >= canvas.x - 1 &&
      panel.y >= canvas.y - 1 &&
      panel.right <= canvas.right + 1 &&
      panel.bottom <= canvas.bottom + 1,
  }
})
check('validation panel title', valid.title, 'Akış doğrulaması')
check('valid workflow message', valid.validText, 'Akış geçerli')
check('valid workflow issue count', valid.issueCount, 0)
check('valid workflow invalid node count', valid.invalidNodes, 0)
check('valid workflow warning node count', valid.warningNodes, 0)
checkTrue('minimap rendered', valid.minimapVisible)
checkTrue('minimap bottom-right', valid.minimapBottomRight)
checkTrue('validation panel rendered on canvas', valid.panelInsideCanvas)

// --- Blocking error state ---------------------------------------------------
await mutateWorkflow('missing-outgoing')
const invalid = await page.evaluate(() => {
  const card = document.querySelector('.workflow-node-card.is-invalid')
  const issue = document.querySelector('.workflow-validation-issue')
  return {
    issueCount: document.querySelectorAll('.workflow-validation-issue').length,
    errorCountText: document.querySelector('.workflow-validation-count')?.textContent?.trim(),
    issueText: issue?.textContent?.trim(),
    invalidCards: document.querySelectorAll('.workflow-node-card.is-invalid').length,
    invalidIcons: document.querySelectorAll('.workflow-node-invalid-icon').length,
    invalidBorder: card ? getComputedStyle(card).borderTopColor : null,
    warningCards: document.querySelectorAll('.workflow-node-card.is-warning').length,
  }
})
check('invalid workflow issue count', invalid.issueCount, 1)
check('invalid workflow count label', invalid.errorCountText, '1 hata')
checkTrue(
  'invalid issue is human readable',
  invalid.issueText?.includes('en az bir çıkış bağlantısı') ?? false,
  invalid.issueText,
)
check('invalid node card count', invalid.invalidCards, 1)
check('invalid node warning icon count', invalid.invalidIcons, 1)
check('invalid node border color', invalid.invalidBorder, 'rgb(244, 63, 94)')
check('error state does not use warning cards', invalid.warningCards, 0)

await page.locator('.workflow-validation-issue button').first().click()
checkTrue(
  'issue click opens node configuration',
  await page.locator('aside[aria-label="Düğüm yapılandırması"]').isVisible(),
)
const focusCheck = await page.evaluate(() => ({
  targetSelected: !!document.querySelector('.react-flow__node[data-id="n-approval-manager-low"].selected'),
  panelHeading: document
    .querySelector('aside[aria-label="Düğüm yapılandırması"] h2')
    ?.textContent?.trim(),
}))
checkTrue(
  'issue click selects the offending node',
  focusCheck.targetSelected,
  JSON.stringify(focusCheck),
)
check('issue click panel shows offending node', focusCheck.panelHeading, 'Yönetici Onayı')

// --- Warning-only topology remains visually distinct ------------------------
await resetToSeed()
await mutateWorkflow('missing-fallback')
const warning = await page.evaluate(() => ({
  issueCount: document.querySelectorAll('.workflow-validation-issue').length,
  warningCountText: document.querySelector('.workflow-validation-count')?.textContent?.trim(),
  warningText: document.querySelector('.workflow-validation-issue')?.textContent?.trim(),
  invalidCards: document.querySelectorAll('.workflow-node-card.is-invalid').length,
  warningCards: document.querySelectorAll(
    '.workflow-node-card.is-warning, .workflow-node-condition.is-warning, .workflow-node-pill.is-warning',
  ).length,
}))
check('warning issue count', warning.issueCount, 1)
check('warning count label', warning.warningCountText, '1 uyarı')
checkTrue(
  'warning explains missing fallback',
  warning.warningText?.includes('otherwise fallback') ?? false,
  warning.warningText,
)
check('warning-only topology has no error cards', warning.invalidCards, 0)
check('warning node card count', warning.warningCards, 1)

// --- Invalid workflow submission is blocked with a readable list ------------
await resetToSeed()
await mutateWorkflow('missing-outgoing')
await page.getByRole('button', { name: 'Talepler' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
await page.getByRole('button', { name: 'Devam et' }).click()
await page.locator('#field-product').fill('Validasyon testi')
await page.locator('#field-quantity').fill('1')
await page.locator('#field-unitPrice').fill('500')
await page.locator('#field-description').fill('Geçersiz akış gönderimi')
checkTrue(
  'invalid workflow disables submit action',
  await page.getByRole('button', { name: 'Talebi Oluştur' }).isDisabled(),
)

const submit = await page.evaluate(() => ({
  alertText: document.querySelector('[role="alert"]')?.textContent?.trim(),
  listItems: [...document.querySelectorAll('.workflow-submit-validation-issue')].map((el) =>
    el.textContent.trim(),
  ),
  requests: JSON.parse(localStorage.getItem('istraflow:state:v1')).state.requests.length,
}))
checkTrue(
  'submission alert explains blocking',
  submit.alertText?.includes('talep oluşturulmadı') ?? false,
  submit.alertText,
)
checkTrue(
  'submission validation list item shown',
  submit.listItems.some((item) => item.includes('en az bir çıkış bağlantısı')),
  JSON.stringify(submit.listItems),
)
check('invalid submission creates no request', submit.requests, 0)

await browser.close()

const failed = results.filter((r) => !r.pass)
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results, consoleErrors }, null, 2))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
