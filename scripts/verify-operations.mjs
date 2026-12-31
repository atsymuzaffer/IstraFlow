// Run against a disposable team server, without any external SQL or HTTP targets.
import { saveLookup } from '../server/lookup.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { launchSystemBrowser } from './browser.mjs'
import { createApp } from '../server/api.ts'
import { createUser } from '../server/auth.ts'
import { openDatabase, readWorkspace } from '../server/database.ts'

delete process.env.ISTRA_SQL_CONFIG
const browser = await launchSystemBrowser()
if (!browser) throw new Error('Set CHROMIUM_PATH or install Chrome or Edge')
const directory = mkdtempSync(join(tmpdir(), 'istra-ui-'))
process.env.ISTRA_HTTP_CONFIG = join(directory, 'endpoints.json')
writeFileSync(
  process.env.ISTRA_HTTP_CONFIG,
  JSON.stringify([
    {
      id: 'maintenance',
      method: 'POST',
      webhook: true,
      url: 'https://events.example.invalid/maintenance',
      fields: ['subject'],
    },
    {
      id: 'orders', operation: 'purchaseOrder', method: 'POST',
      url: 'https://erp.example.invalid/orders', bearerVariable: 'ISTRA_TEST_ERP',
      fields: ['product', 'quantity', 'unitPrice'],
    },
  ]),
)
const db = openDatabase(':memory:')
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const errors = []
const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
const state = () => readWorkspace(db).state
async function capture(page, name) {
  if (process.env.ISTRA_SHOTS) await page.screenshot({ path: process.env.ISTRA_SHOTS + '/' + name + '.png' })
}
async function login(login, role, profile) {
  const password = randomUUID()
  await createUser(db, { login, name: login, role, password })
  if (profile) {
    db.prepare('INSERT INTO staff SELECT id,1,0,? FROM users WHERE login=?').run(
      JSON.stringify(profile),
      login,
    )
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.getByLabel('Kullanıcı adı').fill(login)
  await page.getByLabel('Parola').fill(password)
  await button(page, 'Giriş yap').click()
  await button(page, 'Çıkış yap').waitFor()
  return page
}
async function commit(page, label, action) {
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/commands') && r.request().postDataJSON().command.action === action,
  )
  await button(page, label).click()
  const result = await response
  assert.equal(result.status(), 200, (await result.json()).error)
}
try {
  const designer = await login('eda', 'Admin')
  async function draft(name) {
    await button(designer, 'Yeni süreç').click()
    await designer.getByLabel('Süreç şablonu').selectOption('general')
    await designer.getByLabel('Yeni akış adı').fill(name)
    await commit(designer, 'Taslak oluştur', 'createProcess')
    await button(designer, 'Yayımla').waitFor()
    return state().workflows.at(-1).id
  }
  const title = 'Bakım planlaması'
  await draft(title)
  await commit(designer, 'Otomatik hizala', 'alignDraft')
  await designer.locator('.react-flow__node[data-id="approval"]').click()
  await button(designer, 'Düğümü kopyala').click()
  await commit(designer, 'Düğümü yapıştır', 'pasteStep')
  assert.equal(state().workflows.at(-1).nodes.length, 5)
  await commit(designer, 'Akışta geri al', 'undoDraft')
  await commit(designer, 'Akışta yinele', 'redoDraft')
  await commit(designer, 'Akışta geri al', 'undoDraft')
  assert.equal(state().workflows.at(-1).nodes.length, 4)
  await button(designer, 'Akışı dene').click()
  const dialog = designer.getByRole('dialog')
  await dialog.locator('#field-subject').fill('Üretim hattı')
  await button(dialog, 'Rotayı göster').click()
  await button(dialog, 'Sonraki').click()
  await dialog.locator('[aria-current="step"]').getByText(title).waitFor()
  await button(dialog, 'Oynat').click()
  await button(dialog, 'Duraklat').click()
  await capture(designer, 'rehearsal')
  await button(dialog, 'Denemeyi kapat').click()
  await button(designer, 'Araya adım ekle').click()
  const picker = designer.getByRole('region', { name: 'Araya adım ekle' })
  await picker.getByRole('combobox').selectOption('review')
  await button(picker, 'Süreç işlemi').click()
  await designer.getByLabel('Düğüm adı').fill('Bakım bildirimi')
  await designer.getByLabel('İşlem türü').selectOption('http')
  await designer.getByLabel('Sunucu hedefi').selectOption('orders')
  await designer.getByText(/Eksik alanlar product, quantity, unitPrice/).waitFor()
  assert.equal(await designer.getByLabel('Hata olursa').count(), 0)
  await designer.getByLabel('Sunucu hedefi').selectOption('maintenance')
  await designer.getByRole('checkbox', { name: 'Konu', exact: true }).check()
  await commit(designer, 'Uygula', 'configureWorkflowNode')
  await designer.locator('.react-flow__node').getByText('Bakım bildirimi', { exact: true }).waitFor()
  await capture(designer, 'webhook-step')
  await commit(designer, 'Yayımla', 'publish')
  const owner = await login('deniz', 'Requester')
  await button(owner, 'Süreç başlat — ' + title).click()
  await owner.locator('#field-subject').fill('Günlük kontrol')
  await owner.getByLabel('Zamanlayarak başlat').check()
  await owner.getByLabel('Başlangıç zamanı').fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16))
  await owner.getByRole('combobox', { name: 'Tekrar', exact: true }).selectOption('1')
  await capture(owner, 'plan-request')
  await button(owner, 'Planı kaydet').click()
  await owner.getByText('Süreç planlandı', { exact: true }).waitFor()
  assert.equal(state().requests.length, 0)
  await button(owner, 'Kapat').click()
  await button(owner, 'İş merkezim').click()
  await owner.getByText('Zamanlanmış süreçlerim', { exact: true }).click()
  owner.once('dialog', (d) => d.accept())
  await button(owner, 'Planı iptal et').click()
  await owner.getByText('İptal edildi', { exact: true }).first().waitFor()
  assert.equal(db.prepare('SELECT status FROM schedules').get().status, 'cancelled')
  await button(owner, 'Süreç başlat — ' + title).click()
  await owner.locator('#field-subject').fill('Üretim hattı kontrolü')
  assert.equal(db.prepare('SELECT count(*) AS n FROM deliveries').get().n, 0)
  // Intercept this test server's one outbound delivery without contacting a real receiver.
  const originalFetch = globalThis.fetch
  const deliveries = []
  try {
    globalThis.fetch = async (url, options) => {
      deliveries.push({ url: String(url), data: JSON.parse(options.body).data })
      return new Response(null, { status: 204 })
    }
    await commit(owner, 'Talebi Oluştur', 'submitRequest')
  } finally {
    globalThis.fetch = originalFetch
  }
  assert.deepEqual(deliveries, [
    { url: 'https://events.example.invalid/maintenance', data: { subject: 'Üretim hattı kontrolü' } },
  ])
  await button(owner, 'Talep listesine dön').click()
  await button(owner, 'Dosya ekle').waitFor()
  assert.equal(await button(owner, 'Geri çek').count(), 0)
  await login('efe', 'Manager')
  await login('mert', 'Manager')
  await designer.bringToFront()
  await designer.reload()
  await button(designer, 'Kullanıcılar').click()
  await button(designer, 'Organizasyon şeması').click()
  await designer.getByText('efe', { exact: true }).first().waitFor()
  await capture(designer, 'organization-tree')
  await button(designer, 'Yetki matrisi').click()
  await designer.getByLabel('Matriste ara').fill('deniz')
  await designer.getByRole('checkbox', { name: 'deniz / Yönetici', exact: true }).check()
  await button(designer, 'Yetkileri kaydet').click()
  await designer.getByText('Yetkiler kaydedildi.').waitFor()
  await designer.getByLabel('Matriste ara').fill('')
  await capture(designer, 'role-matrix')
  await button(designer, 'İzin ve vekâlet').click()
  await designer.getByLabel('İzinli çalışan').selectOption({ label: 'efe' })
  await designer.getByRole('combobox', { name: 'Vekil', exact: true }).selectOption({ label: 'mert' })
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  await designer.getByLabel('İlk gün').fill(day(2))
  await designer.getByLabel('Son gün').fill(day(5))
  const [savedLeave] = await Promise.all([
    designer.waitForResponse((r) => r.url().endsWith('/leave') && r.request().method() === 'POST'),
    button(designer, 'İzin planı ekle').click(),
  ])
  assert.equal(savedLeave.status(), 200, (await savedLeave.json()).error)
  await designer.getByText('Planlandı', { exact: true }).first().waitFor()
  await capture(designer, 'absence')
  const actor = db.prepare('SELECT id,name,role FROM users WHERE login=?').get('eda')
  const source = saveLookup(db, actor, {
    name: 'Stok bilgisi',
    connection: 'IstraFlow',
    table: 'Stoklar',
    valueColumn: 'Kod',
    labelColumn: 'Ad',
    extra: ['Fiyat', 'Grup'],
    filters: [],
    descending: false,
    limit: 50,
  })
  await button(designer, 'Şirket raporları').click()
  await button(designer, 'Pano ve SQL raporları').click()
  await button(designer, 'Yeni rapor').click()
  await designer.getByRole('combobox', { name: 'Veri kaynağı', exact: true }).selectOption(source.id)
  await designer.getByLabel('Rapor adı').fill('Gruba göre stok değeri')
  await designer.getByRole('combobox', { name: 'Görünüm', exact: true }).selectOption('bars')
  await designer.getByRole('combobox', { name: 'Grupla', exact: true }).selectOption('Grup')
  await designer.getByRole('combobox', { name: 'Hesaplama', exact: true }).selectOption('sum')
  await designer.getByLabel('Sayısal sütun').selectOption('Fiyat')
  await button(designer, 'Önizle').click()
  await designer.getByText('5.500', { exact: true }).first().waitFor()
  await capture(designer, 'report-editor')
  const [savedReport] = await Promise.all([
    designer.waitForResponse((r) => r.url().endsWith('/board') && r.request().method() === 'POST'),
    button(designer, 'Panoya kaydet').click(),
  ])
  assert.equal(savedReport.status(), 200, (await savedReport.json()).error)
  const card = designer.getByRole('article', { name: 'Gruba göre stok değeri' })
  await card.getByText('5.500', { exact: true }).waitFor()
  for (const [label, suffix] of [
    ['Excel', '.xlsx'],
    ['PDF', '.pdf'],
  ]) {
    const [download] = await Promise.all([designer.waitForEvent('download'), button(card, label).click()])
    assert.ok(download.suggestedFilename().endsWith(suffix))
    assert.equal(await download.failure(), null)
    if (process.env.ISTRA_SHOTS) await download.saveAs(process.env.ISTRA_SHOTS + '/report' + suffix)
  }
  const first = designer.getByRole('article').first()
  const save = designer.waitForResponse((r) => r.url().endsWith('/board') && r.request().method() === 'POST')
  await card.getByTitle('Kartı taşı').dragTo(first)
  assert.equal((await save).status(), 200)
  await first.getByText('Gruba göre stok değeri').waitFor()
  await button(designer, 'Yenile').click()
  await first.getByText('5.500', { exact: true }).waitFor()
  await capture(designer, 'personal-board')
  await designer.setViewportSize({ width: 390, height: 844 })
  assert.ok(await designer.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await capture(designer, 'board-mobile')
  const limited = await login('seda', 'Admin', { roles: ['Admin'], permissions: ['reports'] })
  await button(limited, 'Şirket raporları').click()
  await button(limited, 'Pano ve SQL raporları').click()
  await limited.getByRole('article').first().waitFor()
  assert.equal(await button(limited, 'Excel').count(), 0)
  const settings = await (await limited.request.get(new URL('/api/board', limited.url()).href)).json()
  assert.equal(settings.sources.length, 1)
  const denied = await limited.request.post(new URL('/api/board/run', limited.url()).href, {
    data: { spec: settings.cards[0], format: 'pdf' },
    headers: { 'X-Istra': '1' },
  })
  assert.equal(denied.status(), 403)
  assert.deepEqual(errors, [])
  console.log(
    'Studio tools, rehearsal, schedules, permission changes, leave, dashboard drag and downloads passed.',
  )
} finally {
  await browser.close()
  server.close()
  db.close()
  rmSync(directory, { recursive: true, force: true })
}
