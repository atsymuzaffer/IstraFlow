// Isolated end-to-end checks with generated images, PDF pages and dummy user accounts.
import { QRCodeWriter, BarcodeFormat } from '@zxing/library'
import { pdf } from '../server/boardExport.ts'
import { dispatch } from '../server/commands.ts'
import { saveLookup } from '../server/lookup.ts'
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
  page.setDefaultTimeout(18000)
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
  const name = 'Bakım ve teslim'
  const workflowId = await draft(name)
  const actor = db.prepare('SELECT id,name,role FROM users WHERE login=?').get('eda')
  const fields = [
    { key: 'subject', label: 'Makine', type: 'text', required: true, span: 6 },
    { key: 'code', label: 'Seri numarası', type: 'text', widget: 'scan', required: true, span: 6 },
    { key: 'file', label: 'Servis fişi', type: 'textarea', widget: 'attachment', required: true, span: 6 },
    { key: 'sign', label: 'Teslim alan', type: 'textarea', widget: 'signature', required: true, span: 6 },
    {
      key: 'stock',
      label: 'Bakım işlemleri',
      type: 'grid',
      required: true,
      grid: [
        { key: 'op', label: 'İşlem', type: 'text', required: true },
        {
          key: 'parts',
          label: 'Parçalar',
          type: 'detail',
          required: true,
          children: [
            { key: 'part', label: 'Parça', type: 'text', required: true },
            { key: 'count', label: 'Adet', type: 'number', required: true, sum: true },
          ],
        },
      ],
    },
  ]
  dispatch(db, actor, {
    userId: actor.id,
    revision: readWorkspace(db).revision,
    command: {
      action: 'configureWorkflowNode',
      config: { workflowId, nodeId: 'form', label: 'Teslim', type: 'form', fields },
    },
  })
  await designer.reload()
  await designer.getByLabel('Akış ve sürüm').selectOption(workflowId)
  await button(designer, 'Belge tasarla').click()
  const dialog = designer.getByRole('dialog')
  await dialog.getByLabel('Belge başlığı').fill('Bakım teslim tutanağı')
  await button(dialog, 'Metin').dragTo(dialog.getByText(/Buraya bırakın/))
  await dialog.getByLabel('Metin', { exact: true }).fill('Ekipman kontrol edilerek teslim alınmıştır.')
  for (const i of [1, 2, 3, 4]) await dialog.getByLabel('Yarım').nth(i).check()
  await capture(designer, 'document-layout')
  await button(dialog, 'Önizle').click()
  await dialog.getByText('Ekipman kontrol edilerek teslim alınmıştır.').waitFor()
  await commit(designer, 'Belgeyi kaydet', 'printLayout')
  await commit(designer, 'Yayımla', 'publish')
  const owner = await login('deniz', 'Requester')
  await button(owner, 'Süreç başlat — ' + name).click()
  await owner.locator('#field-subject').fill('Paketleme hattı')
  const matrix = new QRCodeWriter().encode('SR-2026-312', BarcodeFormat.QR_CODE, 240, 240, new Map())
  const cells = Array.from({ length: 240 }, (_, y) =>
    Array.from({ length: 240 }, (_, x) => (matrix.get(x, y) ? 1 : 0)),
  )
  const picture = await owner.evaluate((data) => {
    const c = document.createElement('canvas')
    c.width = c.height = 240
    const ctx = c.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 240, 240)
    ctx.fillStyle = 'black'
    data.forEach((line, y) =>
      line.forEach((pixel, x) => {
        if (pixel) ctx.fillRect(x, y, 1, 1)
      }),
    )
    return c.toDataURL().split(',')[1]
  }, cells)
  await owner
    .getByLabel('Kod görseli')
    .setInputFiles({ name: 'code.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') })
  await owner.getByText('Kod okundu.').waitFor()
  assert.equal(await owner.locator('#field-code').inputValue(), 'SR-2026-312')
  const buffer = await pdf('Servis fişi', {
    headings: ['Parça', 'Adet'],
    sample: 40,
    rows: Array.from({ length: 40 }, (_, i) => ['Kalem ' + (i + 1), i + 1]),
  })
  await owner
    .locator('#field-file')
    .setInputFiles({ name: 'servis.pdf', mimeType: 'application/pdf', buffer })
  await button(owner, 'Dosyayı önizle').click()
  await owner.locator('canvas[width="1120"],canvas[width="1119"]').first().waitFor()
  await button(owner, 'Sonraki sayfa').click()
  await owner.getByText(/^2 \/ /).waitFor()
  await button(owner, 'Önizlemeyi kapat').click()
  const sign = owner.locator('#field-sign')
  await sign.scrollIntoViewIfNeeded()
  const { x, y, width: w, height: h } = await sign.boundingBox()
  await owner.mouse.move(x + 0.16 * w, y + 0.7 * h)
  await owner.mouse.down()
  for (const [a, b] of [
    [0.31, 0.19],
    [0.27, 0.72],
    [0.4, 0.43],
    [0.38, 0.62],
    [0.53, 0.46],
    [0.59, 0.6],
    [0.85, 0.4],
  ])
    await owner.mouse.move(x + a * w, y + b * h, { steps: 7 })
  await owner.mouse.up()
  await sign.locator('polyline:not([points=""])').waitFor()
  await button(owner, 'Satır ekle').click()
  await owner.getByLabel('İşlem 1', { exact: true }).fill('Değişim')
  await button(owner, 'Parçalar 1').click()
  const inner = owner.getByRole('group', { name: 'Parçalar / 1. satır', exact: true })
  await button(inner, 'Satır ekle').click()
  await inner.getByLabel('Parça 1', { exact: true }).fill('Rulman')
  await inner.getByLabel('Adet 1', { exact: true }).fill('2')
  await capture(owner, 'field-capture')
  await commit(owner, 'Talebi Oluştur', 'submitRequest')
  const fileId = state().requests.at(-1).formData.file
  await button(owner, 'Talep listesine dön').click()
  await button(owner, 'Belge önizle').click()
  const sheet = owner.getByRole('dialog').locator('.document-sheet')
  await sheet.getByText('Rulman').waitFor()
  await sheet.getByText('SR-2026-312').waitFor()
  await sheet.getByLabel('Kaydedilen imza').waitFor()
  await capture(owner, 'document-preview')
  await owner.emulateMedia({ media: 'print' })
  assert.ok(await owner.locator('.print-copy').isVisible())
  assert.equal(await owner.locator('#root').isVisible(), false)
  assert.ok((await owner.pdf({ preferCSSPageSize: true })).length > 3000)
  await owner.emulateMedia({ media: 'screen' })
  await button(owner, 'Kapat').click()
  const manager = await login('efe', 'Manager')
  await button(manager, 'İşleme al').click()
  await button(manager, 'Dosyayı önizle').click()
  await button(manager, 'Sonraki sayfa').waitFor()
  await manager.setViewportSize({ width: 390, height: 844 })
  await manager.getByLabel('PDF sayfası').scrollIntoViewIfNeeded()
  assert.ok(await manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await capture(manager, 'document-mobile')
  const route = '/api/form-files/' + fileId
  assert.equal(await manager.evaluate((path) => fetch(path).then((r) => r.status), route), 200)
  assert.equal(await designer.evaluate((path) => fetch(path).then((r) => r.status), route), 404)
  await commit(manager, 'Onayla', 'approve')
  const source = saveLookup(db, actor, {
    name: 'Stok bilgisi',
    connection: 'IstraFlow',
    table: 'Stoklar',
    valueColumn: 'Kod',
    labelColumn: 'Ad',
    extra: ['Fiyat', 'Grup', 'Birim'],
    filters: [],
    descending: false,
    limit: 50,
  })
  await button(designer, 'Şirket raporları').click()
  await button(designer, 'Pano ve SQL raporları').click()
  await button(designer, 'Yeni rapor').click()
  const select = (name, v) => designer.getByRole('combobox', { name, exact: true }).selectOption(v)
  await select('Veri kaynağı', source.id)
  await designer.getByLabel('Rapor adı').fill('Stok kırılımı')
  await select('Görünüm', 'pivot')
  await select('Satır ekseni', 'Grup')
  await select('Sütun ekseni', 'Birim')
  await select('Hesaplama', 'sum')
  await select('Sayısal sütun', 'Fiyat')
  await button(designer, 'SQL parametresi ekle').click()
  await select('Parametre sütunu', 'Fiyat')
  await select('Karşılaştırma', 'gte')
  await designer.getByLabel('Parametre adı').fill('En düşük fiyat')
  await designer.getByLabel('Zorunlu', { exact: true }).check()
  await capture(designer, 'pivot-editor')
  await button(designer, 'Panoya kaydet').click()
  const card = designer.getByRole('article', { name: 'Stok kırılımı' })
  await card.getByLabel('En düşük fiyat').fill('40')
  await button(card, 'Çalıştır').click()
  await card.getByText('5.542,5', { exact: true }).waitFor()
  await card.scrollIntoViewIfNeeded()
  await capture(designer, 'pivot-table')
  await card.getByLabel('En düşük fiyat').fill('1000')
  await button(card, 'Çalıştır').click()
  await card.getByText(/1 kayıt/).waitFor()
  for (const label of ['Excel', 'PDF']) {
    const [download] = await Promise.all([designer.waitForEvent('download'), button(card, label).click()])
    assert.equal(await download.failure(), null)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Documents passed: QR capture, PDF pages, signature, nested grid, print media, access and parameterized pivot exports.',
  )
} catch (e) {
  for (const context of browser.contexts())
    for (const page of context.pages()) console.error((await page.locator('body').innerText()).slice(-420))
  console.error(errors)
  throw e
} finally {
  await browser.close()
  server.close()
  db.close()
}
