// Visual verification screenshots for ticket work.
// Usage: node scripts/screenshots.mjs [outDir] [baseUrl]
// Requires the dev server (or any URL) to be reachable; uses the system
// Chrome/Edge via playwright-core (no bundled browser download).

import { launchSystemBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'

const BASE = process.argv[3] ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1536x864', width: 1536, height: 864 },
  { name: '1366x768', width: 1366, height: 768 },
]

const browser = await launchSystemBrowser()
if (!browser) throw new Error('No system Chrome/Edge channel available')

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
  })
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForSelector('h1')
  await page.screenshot({ path: `${OUT}/designer-${vp.name}.png` })

  await page.getByRole('button', { name: 'Talepler' }).click()
  await page.waitForSelector('h1:has-text("Talepler")')
  await page.screenshot({ path: `${OUT}/requests-${vp.name}.png` })

  await page.getByRole('button', { name: 'Onaylar' }).click()
  await page.waitForSelector('h1:has-text("Onaylar")')
  await page.screenshot({ path: `${OUT}/inbox-${vp.name}.png` })

  await page.close()
}

// Persona switcher open state at desktop size.
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.getByLabel('Demo personaları değiştir').click()
await page.waitForSelector('[role="listbox"]')
await page.screenshot({ path: `${OUT}/persona-switcher.png` })
await page.close()

// Designer selection and editable node configuration panels.
const designer = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await designer.goto(BASE, { waitUntil: 'networkidle' })
await designer.evaluate(() => localStorage.clear())
await designer.reload({ waitUntil: 'networkidle' })
await designer.waitForSelector('.react-flow__node')
await designer.locator('.react-flow__node[data-id="n-condition"]').click()
await designer.waitForSelector('.workflow-node-inspector')
await designer.waitForTimeout(220)
await designer.screenshot({ path: `${OUT}/designer-node-selected.png` })
await designer.screenshot({ path: `${OUT}/designer-config-condition.png` })
await designer.getByRole('button', { name: 'Yapılandırma panelini kapat' }).click()
await designer.locator('.react-flow__node[data-id="n-form"]').click()
await designer.waitForSelector('.workflow-node-inspector')
await designer.waitForTimeout(220)
await designer.screenshot({ path: `${OUT}/designer-config-form.png` })
await designer.getByRole('button', { name: 'Yapılandırma panelini kapat' }).click()
await designer.locator('.react-flow__node[data-id="n-approval-manager"]').click()
await designer.waitForSelector('.workflow-node-inspector')
await designer.waitForTimeout(220)
await designer.screenshot({ path: `${OUT}/designer-config-approval.png` })
await designer.close()

// New Request flow: pick step, form step, success, populated list.
const create = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await create.goto(BASE, { waitUntil: 'networkidle' })
await create.evaluate(() => localStorage.clear())
await create.reload({ waitUntil: 'networkidle' })
await create.getByRole('button', { name: 'Talepler' }).click()
await create.waitForSelector('h1:has-text("Talepler")')

await create.getByRole('button', { name: 'Yeni Talep' }).first().click()
await create.waitForSelector('text=Talebinize uygun iş akışını seçin.')
await create.screenshot({ path: `${OUT}/new-request-pick.png` })

await create.getByRole('button', { name: 'Devam et' }).click()
await create.locator('#field-product').fill('Monitör')
await create.locator('#field-quantity').fill('2')
await create.locator('#field-unitPrice').fill('5000')
await create.locator('#field-description').fill('Depo için ekran alımı')
await create.screenshot({ path: `${OUT}/new-request-form.png` })

await create.getByRole('button', { name: 'Talebi Oluştur' }).click()
await create.waitForSelector('text=Talebiniz oluşturuldu')
await create.screenshot({ path: `${OUT}/new-request-success.png` })

await create.getByRole('button', { name: 'Talep listesine dön' }).click()
await create.waitForSelector('text=Monitör')
await create.screenshot({ path: `${OUT}/requests-populated.png` })
await create.close()

await browser.close()
console.log(`Screenshots written to ${OUT}/`)
