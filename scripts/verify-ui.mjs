// Programmatic UI verification against DESIGN.md tokens and layout specs.
// Usage: node scripts/verify-ui.mjs [baseUrl]
// Prints a JSON report; exits non-zero on failed checks.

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

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1536x864', width: 1536, height: 864 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1280x720', width: 1280, height: 720 }, // required responsive boundary
  { name: '1100x800', width: 1100, height: 800 }, // icon-rail breakpoint check
  { name: '1024x768', width: 1024, height: 768 }, // exact rail breakpoint boundary
  { name: '900x700', width: 900, height: 700 }, // bottom-tab-bar breakpoint check
  { name: '390x700', width: 390, height: 700 }, // narrow mobile bottom-tab check
]

for (const vp of VIEWPORTS) {
  console.log(`--- viewport ${vp.name}`)
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
  })
  page.on('pageerror', (e) => consoleErrors.push(`${vp.name} pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`${vp.name} console: ${m.text()}`)
  })
  try {
    await runViewportChecks(page, vp)
  } catch (error) {
    checkTrue(`${vp.name} interaction flow`, false, String(error).split('\n')[0])
  }
  await page.close()
}

async function runViewportChecks(page, vp) {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForSelector('h1')

  const m = await page.evaluate(() => {
    const aside = document.querySelector('aside')
    const main = document.querySelector('main')
    const header = document.querySelector('header')
    const activeNav = document.querySelector('nav button[aria-current="page"]')
    const activeIcon = activeNav?.querySelector('svg')
    const personaBtn = document.querySelector('button[aria-label="Demo personaları değiştir"]')
    const cs = (el, prop) => (el ? getComputedStyle(el)[prop] : null)
    return {
      sidebarWidth: aside?.getBoundingClientRect().width,
      sidebarHeight: aside?.getBoundingClientRect().height,
      sidebarTop: aside?.getBoundingClientRect().top,
      sidebarBottom: aside?.getBoundingClientRect().bottom,
      mainBottom: main?.getBoundingClientRect().bottom,
      sidebarBg: cs(aside, 'backgroundColor'),
      headerHeight: header?.getBoundingClientRect().height,
      headerBorder: cs(header, 'borderBottomColor'),
      bodyBg: cs(document.body, 'backgroundColor'),
      bodyFont: cs(document.body, 'fontFamily'),
      bodySize: cs(document.body, 'fontSize'),
      activeNavBg: cs(activeNav, 'backgroundColor'),
      activeIconColor: cs(activeIcon, 'color'),
      personaVisible: !!personaBtn,
      h1: document.querySelector('h1')?.textContent,
      emptyText: document.querySelector('main p')?.textContent,
      geistLoaded: document.fonts.check('13px "Geist Sans"'),
    }
  })

  const bottomTabs = vp.width < 1024
  const rail = !bottomTabs && vp.width < 1280
  check(
    `${vp.name} sidebar width`,
    Math.round(m.sidebarWidth),
    bottomTabs ? vp.width : rail ? 56 : 232,
  )
  if (bottomTabs) {
    check(`${vp.name} bottom tab bar height`, Math.round(m.sidebarHeight), 64)
    check(`${vp.name} bottom tab bar is pinned`, Math.round(m.sidebarBottom), vp.height)
    check(`${vp.name} main ends at tab bar`, Math.round(m.mainBottom), Math.round(m.sidebarTop))
  }
  check(`${vp.name} header height`, Math.round(m.headerHeight), 48)
  check(`${vp.name} body bg`, m.bodyBg, 'rgb(9, 9, 11)')
  check(`${vp.name} sidebar bg`, m.sidebarBg, 'rgb(16, 16, 18)')
  check(`${vp.name} body font size`, m.bodySize, '13px')
  checkTrue(`${vp.name} Geist Sans loaded`, m.geistLoaded)
  checkTrue(`${vp.name} persona switcher visible`, m.personaVisible)
  check(`${vp.name} designer title`, m.h1, 'Satın Alma Onay Akışı')

  // View switching
  await page.getByRole('button', { name: 'Talepler' }).click()
  const h1req = await page.evaluate(() => document.querySelector('h1')?.textContent)
  check(`${vp.name} requests nav`, h1req, 'Talepler')
  await page.getByRole('button', { name: 'Onaylar' }).click()
  const h1inbox = await page.evaluate(() => document.querySelector('h1')?.textContent)
  check(`${vp.name} inbox nav`, h1inbox, 'Onaylar')

  // Persona switch + persistence across reload
  await page.getByLabel('Demo personaları değiştir').click()
  await page.waitForSelector('[role="listbox"]')
  if (bottomTabs) {
    const menuBox = await page.locator('[role="listbox"]').boundingBox()
    checkTrue(
      `${vp.name} persona menu stays inside viewport`,
      !!menuBox &&
        menuBox.x >= 0 &&
        menuBox.y >= 0 &&
        menuBox.x + menuBox.width <= vp.width &&
        menuBox.y + menuBox.height <= vp.height - 63,
      JSON.stringify(menuBox),
    )
  }
  const optionCount = await page.locator('[role="option"]').count()
  check(`${vp.name} persona options`, optionCount, 3)
  await page.locator('[role="option"]', { hasText: 'Zeynep' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('h1')
  const after = await page.evaluate(() => ({
    persona: document
      .querySelector('button[aria-label="Demo personaları değiştir"]')
      ?.textContent.trim(),
    view: document.querySelector('h1')?.textContent,
    inboxEmpty: document.querySelector('main p')?.textContent,
  }))
  checkTrue(
    `${vp.name} persona persisted`,
    after.persona?.includes('Zeynep Kaya'),
    after.persona,
  )
  check(`${vp.name} view persisted`, after.view, 'Onaylar')
  checkTrue(
    `${vp.name} inbox empty reflects role`,
    after.inboxEmpty?.includes('Finans Yöneticisi'),
    after.inboxEmpty,
  )
}

// Corrupt-payload reseed in a real browser context.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => consoleErrors.push(`corrupt pageerror: ${e.message}`))
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.evaluate(() => {
      localStorage.setItem('istraflow:state:v1', '{not-json')
      localStorage.setItem('istraflow:ui:v1', '{also-bad')
    })
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('h1')
    const state = await page.evaluate(() => {
      const raw = localStorage.getItem('istraflow:state:v1')
      return raw ? JSON.parse(raw).state.personas.length : -1
    })
    check('corrupt payload reseeds personas', state, 3)
    checkTrue(
      'corrupt payload no pageerror',
      !consoleErrors.some((e) => e.startsWith('corrupt')),
    )
  } catch (error) {
    checkTrue('corrupt payload reseed', false, String(error).split('\n')[0])
  }
  await page.close()
}

// Persona switcher keyboard interaction and focus restoration.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  try {
    await page.goto(BASE, { waitUntil: 'networkidle' })
    const trigger = page.getByLabel('Demo personaları değiştir')
    await trigger.focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('[role="listbox"]')
    const initialActive = await page.evaluate(
      () => document.activeElement?.textContent ?? '',
    )
    checkTrue(
      'persona menu moves focus into options',
      initialActive.includes('Mert Aydın'),
      initialActive,
    )
    await page.keyboard.press('ArrowDown')
    const arrowActive = await page.evaluate(
      () => document.activeElement?.textContent ?? '',
    )
    checkTrue(
      'persona arrow key moves option focus',
      arrowActive.includes('Elif Şahin'),
      arrowActive,
    )
    await page.keyboard.press('Escape')
    await page.waitForTimeout(120)
    const focusState = await page.evaluate(() => ({
      listboxOpen: !!document.querySelector('[role="listbox"]'),
      activeIsTrigger:
        document.activeElement?.getAttribute('aria-label') ===
        'Demo personaları değiştir',
    }))
    check('persona escape closes menu', focusState.listboxOpen, false)
    checkTrue('persona escape restores trigger focus', focusState.activeIsTrigger)
  } catch (error) {
    checkTrue('persona keyboard interaction', false, String(error).split('\n')[0])
  }
  await page.close()
}

// Cross-tab domain synchronization in one real browser context.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const pageA = await context.newPage()
  const pageB = await context.newPage()
  const product = 'Sekme eşzamanlılık testi'
  try {
    await pageA.goto(BASE, { waitUntil: 'networkidle' })
    await pageB.goto(BASE, { waitUntil: 'networkidle' })
    await pageB.getByRole('button', { name: 'Talepler' }).click()
    await pageB.waitForSelector('h1:has-text("Talepler")')

    await pageA.getByRole('button', { name: 'Talepler' }).click()
    await pageA.getByRole('button', { name: 'Yeni Talep' }).first().click()
    await pageA.getByRole('button', { name: 'Devam et' }).click()
    await pageA.locator('#field-product').fill(product)
    await pageA.locator('#field-quantity').fill('1')
    await pageA.locator('#field-unitPrice').fill('500')
    await pageA.getByRole('button', { name: 'Talebi Oluştur' }).click()
    await pageA.waitForSelector('text=Talebiniz oluşturuldu')

    await pageB
      .getByRole('region', { name: 'Talep listesi' })
      .getByText(product)
      .waitFor({ timeout: 2500 })
    checkTrue('cross-tab domain state syncs without reload', true)
  } catch (error) {
    checkTrue('cross-tab domain state syncs without reload', false, String(error).split('\n')[0])
  }
  await context.close()
}

// Persistence degradation is surfaced instead of silently losing work.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  try {
    await page.addInitScript(() => {
      const originalSetItem = Storage.prototype.setItem
      Storage.prototype.setItem = function setItem(key, value) {
        if (key === 'istraflow:state:v1') {
          throw new DOMException('quota exceeded', 'QuotaExceededError')
        }
        return originalSetItem.call(this, key, value)
      }
    })
    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.waitForSelector('h1')
    const visible = await page
      .getByRole('alert')
      .filter({ hasText: 'depolama' })
      .isVisible()
    checkTrue('persistence failure warning visible', visible)
  } catch (error) {
    checkTrue('persistence failure warning visible', false, String(error).split('\n')[0])
  }
  await page.close()
}

await browser.close()

const failed = results.filter((r) => !r.pass)
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results, consoleErrors }, null, 2))
process.exit(failed.length || consoleErrors.length ? 1 : 0)
