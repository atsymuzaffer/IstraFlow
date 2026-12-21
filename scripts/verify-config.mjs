// Node configuration panel verification: type-specific editors,
// save/cancel behavior, validation, routing/snapshot isolation, persistence,
// panel motion and deletion safety. Uses isolated browser localStorage.
// Usage: node scripts/verify-config.mjs [baseUrl]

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
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(350)

const panel = page.locator('.workflow-node-inspector')

async function domainState() {
  return page.evaluate(() => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw ? JSON.parse(raw).state : null
  })
}

async function workflow() {
  return (await domainState())?.workflows[0]
}

async function openPanel(nodeId) {
  await page.locator(`.react-flow__node[data-id="${nodeId}"]`).click()
  await page.waitForSelector('.workflow-node-inspector')
  await page.waitForTimeout(220)
}

async function closePanel() {
  const close = panel.getByRole('button', { name: 'Yapılandırma panelini kapat' })
  if (await close.count()) await close.click()
  await page.waitForTimeout(80)
}

async function applyPanel() {
  await panel.getByRole('button', { name: 'Uygula' }).click()
  await page.waitForTimeout(240)
}

async function goToDesigner() {
  await page.getByRole('button', { name: 'Akış Tasarımı' }).click()
  await page.waitForSelector('.react-flow__node')
  await page.waitForTimeout(200)
}

async function createPurchaseRequest({ product, quantity, unitPrice, description }) {
  await page.getByRole('button', { name: 'Talepler' }).click()
  await page.waitForSelector('h1:has-text("Talepler")')
  await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
  await page.waitForSelector('text=Talebinize uygun iş akışını seçin.')
  await page.getByRole('button', { name: 'Devam et' }).click()
  await page.locator('#field-product').fill(product)
  await page.locator('#field-quantity').fill(quantity)
  await page.locator('#field-unitPrice').fill(unitPrice)
  await page.locator('#field-description').fill(description)
  await page.getByRole('button', { name: 'Talebi Oluştur' }).click()
  await page.waitForSelector('text=Talebiniz oluşturuldu')
  const state = await domainState()
  const request = state.requests.at(-1)
  await page.getByRole('button', { name: 'Talep listesine dön' }).click()
  await page.waitForTimeout(160)
  return request
}

// --- Panel opening, overlay geometry and blank-canvas close -----------------
const canvasBefore = await page.locator('.workflow-designer-canvas').boundingBox()
await openPanel('n-condition')
const panelGeometry = await page.evaluate(() => {
  const el = document.querySelector('.workflow-node-inspector')
  const rect = el?.getBoundingClientRect()
  const style = el ? getComputedStyle(el) : null
  return {
    width: rect?.width,
    position: style?.position,
    animationName: style?.animationName,
    animationDuration: style?.animationDuration,
    animationTiming: style?.animationTimingFunction,
    shadow: style?.boxShadow,
  }
})
const canvasAfter = await page.locator('.workflow-designer-canvas').boundingBox()
check('panel width is 320px', Math.round(panelGeometry.width), 320)
check('panel overlays as absolute floating surface', panelGeometry.position, 'absolute')
check('canvas width is not pushed by panel', Math.round(canvasAfter.width), Math.round(canvasBefore.width))
check('panel enter animation name', panelGeometry.animationName, 'panel-enter')
check('panel enter animation duration', panelGeometry.animationDuration, '0.16s')
checkTrue('panel uses floating elevation', panelGeometry.shadow !== 'none', panelGeometry.shadow)
checkTrue('condition editor visible', await panel.getByText('Koşul kuralı').isVisible())
checkTrue('branch editor visible', await panel.getByText('Dallar').isVisible())

await page.setViewportSize({ width: 1023, height: 768 })
await page.waitForTimeout(180)
const compactPanelGeometry = await page.evaluate(() => {
  const panel = document.querySelector('.workflow-node-inspector')?.getBoundingClientRect()
  const canvas = document.querySelector('.workflow-designer-canvas')?.getBoundingClientRect()
  const zIndexOf = (selector) => {
    const el = document.querySelector(selector)
    return el ? Number(getComputedStyle(el).zIndex) : -1
  }
  return {
    widthRatio: panel && canvas ? panel.width / canvas.width : 0,
    leftOffset: panel && canvas ? panel.left - canvas.left : 999,
    panelZ: zIndexOf('.workflow-node-inspector'),
    railZ: zIndexOf('.workflow-node-rail'),
    validationZ: zIndexOf('.workflow-validation-panel'),
  }
})
checkTrue('below 1024px panel becomes a full-width sheet', compactPanelGeometry.widthRatio > 0.99, compactPanelGeometry.widthRatio)
checkTrue('full-width sheet aligns with canvas edge', Math.abs(compactPanelGeometry.leftOffset) < 2, compactPanelGeometry.leftOffset)
checkTrue(
  'full-width sheet covers floating canvas controls',
  compactPanelGeometry.panelZ > compactPanelGeometry.railZ &&
    compactPanelGeometry.panelZ > compactPanelGeometry.validationZ,
  JSON.stringify(compactPanelGeometry),
)
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(180)

await page.locator('.react-flow__pane').click({ position: { x: 450, y: 760 } })
await page.waitForTimeout(140)
check('blank canvas click closes panel', await panel.count(), 0)

await openPanel('n-condition')
await page.getByRole('button', { name: 'Talepler' }).click()
await page.waitForSelector('h1:has-text("Talepler")')
await goToDesigner()
check('leaving designer clears transient panel selection', await panel.count(), 0)

// --- Start/End labels, cancel behavior and keyboard deletion safety ---------
await openPanel('n-start')
const startName = panel.getByLabel('Düğüm adı')
await startName.click()
await page.keyboard.press('End')
await page.keyboard.press('Backspace')
check('typing backspace in input does not delete node', (await workflow()).nodes.length, 7)
await startName.fill('Süreç başlangıcı')
checkTrue('dirty state visible before apply', await panel.getByText('Kaydedilmemiş değişiklik var.').isVisible())
check('apply enabled while dirty', await panel.getByRole('button', { name: 'Uygula' }).isEnabled(), true)
await applyPanel()
let currentWorkflow = await workflow()
check(
  'start label saved to domain state',
  currentWorkflow.nodes.find((node) => node.id === 'n-start')?.label,
  'Süreç başlangıcı',
)
checkTrue(
  'start label reflected on canvas',
  await page.locator('.react-flow__node[data-id="n-start"]').getByText('Süreç başlangıcı').isVisible(),
)
await closePanel()

await openPanel('n-end')
const endName = panel.getByLabel('Düğüm adı')
await endName.fill('Kapanış')
await panel.getByRole('button', { name: 'Vazgeç' }).click()
await page.waitForTimeout(120)
check('cancel restores draft without saving', await endName.inputValue(), 'Bitiş')
check(
  'cancel leaves end domain label unchanged',
  (await workflow()).nodes.find((node) => node.id === 'n-end')?.label,
  'Bitiş',
)
checkTrue('cancel keeps panel context open', await panel.isVisible())
await closePanel()

// --- Approval role editing ---------------------------------------------------
await openPanel('n-approval-manager')
const roleSelect = panel.getByLabel('Onay rolü')
const roleOptions = await roleSelect.locator('option').evaluateAll((options) =>
  options.map((option) => ({ value: option.value, label: option.textContent.trim() })),
)
check('approval role options use domain approver roles', roleOptions, [
  { value: 'Manager', label: 'Yönetici' },
  { value: 'Finance Manager', label: 'Finans Yöneticisi' },
])
await roleSelect.selectOption('Finance Manager')
await applyPanel()
check(
  'approval role saved',
  (await workflow()).nodes.find((node) => node.id === 'n-approval-manager')?.config.role,
  'Finance Manager',
)
check(
  'approval role reflected in node summary',
  await page.locator('.react-flow__node[data-id="n-approval-manager"] .workflow-node-summary').textContent(),
  'Finans Yöneticisi rolü',
)
await panel.getByLabel('Onay rolü').selectOption('Manager')
await applyPanel()
check(
  'approval role restored for routing fixture',
  (await workflow()).nodes.find((node) => node.id === 'n-approval-manager')?.config.role,
  'Manager',
)
await closePanel()

// --- Baseline request before condition editing -------------------------------
const originalRequest = await createPurchaseRequest({
  product: 'Eşik testi ekipmanı',
  quantity: '1',
  unitPrice: '15000',
  description: 'Önceki rota doğrulaması',
})
let state = await domainState()
const originalExecution = state.executions.find((execution) => execution.requestId === originalRequest.id)
check('baseline request count', state.requests.length, 1)
check('baseline execution uses original high route', originalExecution?.currentNodeId, 'n-approval-manager')
check('baseline snapshot threshold', originalExecution?.workflowSnapshot.nodes.find((node) => node.id === 'n-condition')?.config.rule.value, 10000)

// --- Condition rule and branch label editing --------------------------------
await goToDesigner()
await openPanel('n-condition')
const operatorOptions = await panel.getByLabel('Operatör').locator('option').evaluateAll((options) =>
  options.map((option) => option.value),
)
check('condition operator set', operatorOptions, ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains'])
const fieldOptions = await panel.getByLabel('Karşılaştırma alanı').locator('option').evaluateAll((options) =>
  options.map((option) => option.value),
)
checkTrue('condition field options come from form fields', fieldOptions.includes('total') && fieldOptions.includes('product'), fieldOptions.join(','))

await panel.getByLabel('Düğüm adı').fill('Tutar eşiği')
await panel.getByLabel('Operatör').selectOption('gt')
await panel.getByLabel('Değer').fill('20000')
const branchInputs = panel.locator('input[aria-label$="dalı"]')
check('condition exposes both outgoing branches', await branchInputs.count(), 2)
await branchInputs.nth(0).fill('yüksek')
await applyPanel()

currentWorkflow = await workflow()
const condition = currentWorkflow.nodes.find((node) => node.id === 'n-condition')
check('condition label saved', condition?.label, 'Tutar eşiği')
check('condition rule saved', condition?.config.rule, { field: 'total', operator: 'gt', value: 20000 })
check(
  'condition branch labels saved atomically',
  currentWorkflow.edges.filter((edge) => edge.sourceNodeId === 'n-condition').map((edge) => edge.label),
  ['yüksek', 'otherwise'],
)
check(
  'condition canvas summary updated',
  await page.locator('.react-flow__node[data-id="n-condition"] .workflow-node-summary').textContent(),
  'Toplam > 20.000 ₺',
)
check(
  'canvas edge labels updated',
  await page.locator('.workflow-edge-label').evaluateAll((els) => els.map((el) => el.textContent.trim())),
  ['yüksek', '20.000 ₺ ve altı'],
)
check('apply disabled after clean save', await panel.getByRole('button', { name: 'Uygula' }).isDisabled(), true)
checkTrue('save success feedback visible', await page.getByText('Düğüm yapılandırması kaydedildi.').isVisible())

// --- Refresh persistence ------------------------------------------------------
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(350)
currentWorkflow = await workflow()
check('condition configuration persisted after refresh', currentWorkflow.nodes.find((node) => node.id === 'n-condition')?.config.rule, { field: 'total', operator: 'gt', value: 20000 })
check(
  'custom branch label persisted after refresh',
  currentWorkflow.edges.find((edge) => edge.id === 'e-condition-manager-high')?.label,
  'yüksek',
)
check(
  'canvas edge labels restored after refresh',
  await page.locator('.workflow-edge-label').evaluateAll((els) => els.map((el) => el.textContent.trim())),
  ['yüksek', '20.000 ₺ ve altı'],
)

// --- Edited routing applies only to new submissions ---------------------------
const replacementRequest = await createPurchaseRequest({
  product: 'Eşik sonrası ekipman',
  quantity: '1',
  unitPrice: '15000',
  description: 'Güncel rota doğrulaması',
})
state = await domainState()
const replacementExecution = state.executions.find((execution) => execution.requestId === replacementRequest.id)
const originalAfterEdit = state.executions.find((execution) => execution.requestId === originalRequest.id)
check('replacement request count', state.requests.length, 2)
check('edited condition routes same amount to low branch', replacementExecution?.currentNodeId, 'n-approval-manager-low')
check('original execution remains on original route', originalAfterEdit?.currentNodeId, 'n-approval-manager')
check('original snapshot threshold remains unchanged', originalAfterEdit?.workflowSnapshot.nodes.find((node) => node.id === 'n-condition')?.config.rule.value, 10000)
check('replacement snapshot uses edited threshold', replacementExecution?.workflowSnapshot.nodes.find((node) => node.id === 'n-condition')?.config.rule.value, 20000)

// --- Form field CRUD and generated request form synchronization ---------------
await goToDesigner()
await openPanel('n-form')
check('form editor renders seeded field cards', await panel.locator('.rounded-lg.border').count(), 5)
checkTrue('computed field derivation hint visible', await panel.getByText('Hesaplama: Adet × Birim Fiyat').isVisible())
await panel.locator('input[value="Ürün"]').fill('Ürün veya hizmet')
await panel.getByRole('button', { name: 'Alan ekle' }).click()
await page.waitForTimeout(120)
check('form field add updates draft list', await panel.locator('.rounded-lg.border').count(), 6)
const newFieldCard = panel.locator('.rounded-lg.border').nth(5)
await newFieldCard.locator('input').nth(0).fill('vendor')
await newFieldCard.locator('input').nth(1).fill('Tedarikçi')
await newFieldCard.locator('input[type="checkbox"]').check()
await panel.getByRole('button', { name: 'Açıklama alanını sil' }).click()
check('form field remove updates draft list', await panel.locator('.rounded-lg.border').count(), 5)
await applyPanel()

currentWorkflow = await workflow()
const formNode = currentWorkflow.nodes.find((node) => node.id === 'n-form')
check('form field count saved', formNode?.config.fields.length, 5)
check('form field labels saved', formNode?.config.fields.map((field) => field.label), [
  'Ürün veya hizmet',
  'Adet',
  'Birim Fiyat',
  'Toplam',
  'Tedarikçi',
])
check('new form field saved', formNode?.config.fields.at(-1), {
  key: 'vendor',
  label: 'Tedarikçi',
  type: 'text',
  required: true,
})
checkTrue('description field removed', !formNode?.config.fields.some((field) => field.key === 'description'))
check('computed total rule preserved', formNode?.config.fields.find((field) => field.key === 'total')?.computed, {
  op: 'multiply',
  operands: ['quantity', 'unitPrice'],
})
check(
  'form canvas summary updated',
  await page.locator('.react-flow__node[data-id="n-form"] .workflow-node-summary').textContent(),
  '5 alan, 5 zorunlu',
)
await closePanel()

await page.getByRole('button', { name: 'Talepler' }).click()
await page.getByRole('button', { name: 'Yeni Talep' }).first().click()
await page.getByRole('button', { name: 'Devam et' }).click()
checkTrue('edited product label reaches request form', await page.getByText('Ürün veya hizmet').first().isVisible())
checkTrue('new vendor field reaches request form', await page.getByText('Tedarikçi').first().isVisible())
check('removed description absent from request form', await page.locator('#field-description').count(), 0)
checkTrue('computed total remains read-only', await page.locator('#field-total[readonly]').count() === 1)
await page.getByRole('button', { name: 'Vazgeç' }).click()
await goToDesigner()

// --- Validation feedback and atomic no-partial-write behavior -----------------
await openPanel('n-form')
const keysBeforeInvalid = (await workflow()).nodes.find((node) => node.id === 'n-form')?.config.fields.map((field) => field.key)
await panel.locator('input[value="quantity"]').fill('product')
await page.waitForTimeout(120)
check(
  'duplicate form key inline validation shown for both inputs before apply',
  await panel.getByText('Form alanı anahtarları benzersiz olmalı.').count(),
  2,
)
check(
  'duplicate form key inputs marked invalid before apply',
  await panel.locator('input[value="product"][aria-invalid="true"]').count(),
  2,
)
check('apply disabled while form validation invalid', await panel.getByRole('button', { name: 'Uygula' }).isDisabled(), true)
check(
  'duplicate form key inputs expose error descriptions',
  await panel.locator('input[value="product"][aria-invalid="true"][aria-describedby]').count(),
  2,
)
check(
  'invalid form edit does not partially write',
  (await workflow()).nodes.find((node) => node.id === 'n-form')?.config.fields.map((field) => field.key),
  keysBeforeInvalid,
)
await panel.getByRole('button', { name: 'Vazgeç' }).click()
check('cancel restores invalid field draft', await panel.locator('input[value="quantity"]').count(), 1)
await panel.locator('input[value="quantity"]').fill('amount')
await applyPanel()
currentWorkflow = await workflow()
check(
  'operand field key rename saved',
  currentWorkflow.nodes.find((node) => node.id === 'n-form')?.config.fields.map((field) => field.key),
  ['product', 'amount', 'unitPrice', 'total', 'vendor'],
)
check(
  'computed operands follow operand key rename',
  currentWorkflow.nodes.find((node) => node.id === 'n-form')?.config.fields.find((field) => field.key === 'total')?.computed,
  { op: 'multiply', operands: ['amount', 'unitPrice'] },
)
await closePanel()

await openPanel('n-condition')
await panel.getByLabel('Değer').fill('sayı değil')
await page.waitForTimeout(120)
checkTrue('numeric condition inline validation visible before apply', await panel.getByText('Sayısal koşul operatörleri için değer geçerli bir sayı olmalı.').isVisible())
check('numeric condition input marked invalid before apply', await panel.getByLabel('Değer').getAttribute('aria-invalid'), 'true')
check('apply disabled while condition validation invalid', await panel.getByRole('button', { name: 'Uygula' }).isDisabled(), true)
checkTrue('numeric condition validation visible', await panel.getByText('Sayısal koşul operatörleri için değer geçerli bir sayı olmalı.').isVisible())
check(
  'invalid condition edit does not write',
  (await workflow()).nodes.find((node) => node.id === 'n-condition')?.config.rule.value,
  20000,
)
await panel.getByRole('button', { name: 'Vazgeç' }).click()
await closePanel()

// --- Empty form-field state ----------------------------------------------------
await openPanel('n-form')
const removeFieldButtons = panel.getByRole('button', { name: /alanını sil/ })
const removableFieldCount = await removeFieldButtons.count()
for (let index = 0; index < removableFieldCount; index += 1) {
  await removeFieldButtons.first().click()
}
checkTrue('empty form field state visible', await panel.getByText('Henüz form alanı yok; ilk alanı ekleyin.').isVisible())
await closePanel()

// --- Empty branch state and panel-based deletion -------------------------------
const beforeAddCount = (await workflow()).nodes.length
await page.getByRole('button', { name: 'Koşul düğümü ekle' }).click()
await page.waitForFunction((count) => {
  const raw = localStorage.getItem('istraflow:state:v1')
  return raw && JSON.parse(raw).state.workflows[0].nodes.length === count + 1
}, beforeAddCount)
await page.waitForSelector('.workflow-node-inspector')
await page.waitForTimeout(220)
checkTrue('empty outgoing branch state visible', await panel.getByText('Bu koşuldan çıkan bağlantı henüz yok.').isVisible())
const addedConditionId = (await workflow()).nodes.find((node) => node.id.startsWith('node-'))?.id
await panel.getByRole('button', { name: 'Düğümü sil' }).click()
await page.waitForFunction((nodeId) => {
  const raw = localStorage.getItem('istraflow:state:v1')
  if (!raw) return false
  const workflow = JSON.parse(raw).state.workflows[0]
  return !workflow.nodes.some((node) => node.id === nodeId)
}, addedConditionId)
check('panel delete removes isolated added node', (await workflow()).nodes.length, beforeAddCount)
check('panel closes after deleting selected node', await panel.count(), 0)
checkTrue('delete feedback visible', await page.getByText('düğümü silindi.').isVisible())

// --- Reduced motion -----------------------------------------------------------
await page.emulateMedia({ reducedMotion: 'reduce' })
await openPanel('n-start')
const reducedAnimation = await page.evaluate(() => {
  const el = document.querySelector('.workflow-node-inspector')
  return el ? getComputedStyle(el).animationName : null
})
check('reduced motion disables panel animation', reducedAnimation, 'none')
await closePanel()
await page.emulateMedia({ reducedMotion: 'no-preference' })

await browser.close()

const failed = results.filter((r) => !r.pass)
console.log(
  JSON.stringify(
    { passed: results.length - failed.length, failed: failed.length, results, consoleErrors },
    null,
    2,
  ),
)
process.exit(failed.length || consoleErrors.length ? 1 : 0)
