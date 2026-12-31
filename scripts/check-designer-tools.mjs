import assert from 'node:assert/strict'

export async function checkDesignerTools({ designer, owner, draft, button, commit, state, capture }) {
  const click = (label) => button(designer, label).click()
  const label = (page, name) => page.getByLabel(name, { exact: true })
  const current = () => state().workflows.at(-1)
  const name = 'Servis değerlendirmesi'
  await designer.bringToFront()
  await designer.reload()
  const dialog = designer.getByRole('dialog', { name: 'Düğümleri bağla' })
  async function open(source) {
    await click('Düğümleri bağla')
    await dialog.getByRole('combobox', { name: 'Kaynak düğüm', exact: true }).selectOption(source)
  }
  const target = dialog.getByRole('combobox', { name: 'Hedef düğüm', exact: true })
  // Exercise both condition outputs in a disposable new version.
  const seed = state().workflows[0]
  await label(designer, 'Akış ve sürüm').selectOption(seed.id)
  await click('Yeni sürüm')
  await open('n-condition')
  const branch = dialog.getByRole('combobox', { name: 'Çıkış dalı' })
  assert.match(await branch.locator('option').first().innerText(), /Koşul sağlanırsa/)
  await branch.selectOption('1')
  assert.match(await branch.locator('option:checked').innerText(), /Koşul sağlanmazsa/)
  await target.selectOption('n-end')
  await capture(designer, 'connect-condition')
  await commit(designer, 'Hedefi değiştir', 'retargetWorkflowEdge')
  assert.equal(current().edges.find((e) => e.label === 'otherwise').targetNodeId, 'n-end')
  assert.equal(current().edges.find((e) => e.label === 'match').targetNodeId, 'n-approval-manager')
  assert.deepEqual(state().workflows[0], seed)
  // At the narrowest supported width the palette must not cover the controls.
  await designer.setViewportSize({ width: 320, height: 844 })
  const rail = await designer.locator('.workflow-node-rail').boundingBox()
  const map = await designer.locator('.workflow-minimap').boundingBox()
  const zoom = await designer.locator('.workflow-canvas-controls').boundingBox()
  const connectButton = await button(designer, 'Düğümleri bağla').boundingBox()
  assert.ok(zoom.y + zoom.height <= rail.y && map.y + map.height <= rail.y)
  assert.ok(zoom.x + zoom.width <= map.x && connectButton.x + connectButton.width <= map.x)
  assert.ok(connectButton.y + connectButton.height <= zoom.y)
  await open('n-condition')
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await designer.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await designer.setViewportSize({ width: 1440, height: 900 })
  await draft(name)
  await open('form')
  assert.deepEqual(await target.locator('option').evaluateAll((items) => items.map((o) => o.value)), [
    '',
    'end',
  ])
  await target.selectOption('end')
  await capture(designer, 'connect')
  await commit(designer, 'Hedefi değiştir', 'retargetWorkflowEdge')
  assert.equal(current().edges.find((e) => e.id === 'review').targetNodeId, 'end')
  await open('form')
  designer.once('dialog', (d) => d.accept())
  await commit(designer, 'Bağlantıyı kaldır', 'removeWorkflowEdge')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(current().edges.length, 2)
  const center = async (node, side) => {
    const r = await designer.locator('[data-id="' + node + '"] .react-flow__handle-' + side).boundingBox()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }
  const original = current().nodes.find((n) => n.id === 'form').position
  const [x, y] = await center('form', 'right')
  const [a, b] = await center('approval', 'left')
  const connected = designer.waitForResponse(
    (r) => r.url().endsWith('/commands') && r.request().postDataJSON().command.action === 'addWorkflowEdge',
  )
  // Ten pixels below the center previously dragged the node and opened its inspector.
  await designer.mouse.move(x, y + 10)
  await designer.mouse.down()
  await designer.mouse.move(a, b + 10, { steps: 15 })
  await designer.mouse.up()
  assert.equal((await connected).status(), 200)
  assert.deepEqual(current().nodes.find((n) => n.id === 'form').position, original)
  assert.equal(current().edges.at(-1).targetNodeId, 'approval')
  assert.equal(await designer.locator('.workflow-node-inspector').count(), 0)
  // An occupied output opens a confirmation. Escape keeps the existing edge.
  const [ex, ey] = await center('end', 'left')
  await designer.mouse.move(x, y)
  await designer.mouse.down()
  await designer.mouse.move(ex, ey, { steps: 15 })
  await designer.mouse.up()
  await dialog.waitFor()
  assert.equal(await target.inputValue(), 'end')
  await designer.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(current().edges.at(-1).targetNodeId, 'approval')
  await open('form')
  designer.once('dialog', (d) => d.accept())
  await commit(designer, 'Bağlantıyı kaldır', 'removeWorkflowEdge')
  await dialog.waitFor({ state: 'hidden' })
  const cardCenter = async (node) => {
    const box = await designer.locator('.react-flow__node[data-id="' + node + '"]').boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  async function dropOn(node) {
    const [left, top] = await cardCenter(node)
    await designer.mouse.move(x, y)
    await designer.mouse.down()
    await designer.mouse.move(left, top, { steps: 15 })
    await designer.mouse.up()
  }
  await dropOn('start')
  await dropOn('form')
  assert.equal(await designer.locator('.workflow-node-inspector').count(), 0)
  assert.equal(current().edges.length, 2)
  const created = designer.waitForResponse(
    (r) => r.url().endsWith('/commands') && r.request().postDataJSON().command.action === 'addWorkflowEdge',
  )
  await dropOn('approval')
  assert.equal((await created).status(), 200)
  assert.equal(current().edges.at(-1).targetNodeId, 'approval')
  assert.equal(current().edges.length, 3)
  await open('form')
  designer.once('dialog', (d) => d.accept())
  await commit(designer, 'Bağlantıyı kaldır', 'removeWorkflowEdge')
  await open('form')
  await target.selectOption('approval')
  await commit(designer, 'Bağla', 'addWorkflowEdge')
  assert.equal(current().edges.length, 3)

  // A port click must not bubble up to the inspector before the next click.
  await designer.locator('[data-id="form"] .react-flow__handle-right').click()
  assert.equal(await designer.locator('.workflow-node-inspector').count(), 0)
  await designer.locator('[data-id="end"] .react-flow__handle-left').click()
  await dialog.waitFor()
  assert.equal(await target.inputValue(), 'end')
  await designer.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await designer.locator('.workflow-node-inspector').count(), 0)
  const cell = (page, key) => page.locator('.form-cell[data-field="' + key + '"]')
  const pick = (key, extend = false) =>
    cell(designer, key)
      .locator('button[draggable]')
      .click({ modifiers: extend ? ['Shift'] : [] })
  const checkRow = async (page, same) => {
    const left = await cell(page, 'subject').boundingBox()
    const right = await cell(page, 'description').boundingBox()
    assert.equal(left.y === right.y, same)
  }
  await designer.locator('.react-flow__node[data-id="form"]').click()
  await click('Form tasarla')
  await pick('description', true)
  await designer.locator('summary').filter({ hasText: 'Satır şablonları' }).click()
  await click('4 + 8 sütun')
  await click('Seçime uygula')
  assert.equal(await cell(designer, 'subject').getAttribute('data-span'), '4')
  await click('Geri al')
  assert.equal(await cell(designer, 'subject').getAttribute('data-span'), '12')
  await click('Yinele')
  await designer.getByRole('combobox', { name: 'Tablet genişliği', exact: true }).selectOption('12')
  await designer.getByRole('combobox', { name: 'Telefon genişliği', exact: true }).selectOption('6')
  await label(designer, 'Kart içinde göster').check()
  await click('4 + 4 + 4 sütun')
  await click('Yeni satır ekle')
  assert.equal(await designer.locator('.form-cell').count(), 5)
  await pick('alan3')
  await designer.getByRole('combobox', { name: 'Alan türü', exact: true }).selectOption('number')
  await click('Geri al')
  await click('Geri al')
  assert.equal(await designer.locator('.form-cell').count(), 2)
  const tools = designer.getByLabel('Form araçları')
  assert.equal(await tools.locator('button[draggable]').count(), 27)
  const search = label(tools, 'Araç ara')
  await button(tools, 'Sayı ve puan').click()
  assert.equal(await button(tools, 'Yıldız puanı').count(), 0)
  await search.fill('YILDIZ')
  assert.equal(await button(tools, 'Yıldız puanı').count(), 1)
  await search.clear()
  assert.equal(await button(tools, 'Yıldız puanı').count(), 0)
  await button(tools, 'Sayı ve puan').click()
  for (const [control, caption, values] of [
    ['Yıldız puanı', 'Hizmet puanı'],
    ['Yüzde kaydırıcısı', 'Tamamlanma'],
    ['Artırmalı sayı', 'Kişi sayısı'],
    ['Seçim düğmeleri', 'Servis şekli', 'Yerinde\nUzaktan'],
    ['Açma kapama anahtarı', 'Tekrar aranmak istiyorum'],
    ['Aramalı liste', 'Şube', 'İzmir\nBursa\nAnkara'],
    ['Etiket seçimi', 'İşlemler', 'Kurulum\nEğitim\nBakım'],
  ]) {
    await button(tools, control).click()
    await label(designer, 'Alan etiketi').fill(caption)
    if (values)
      await designer.getByRole('textbox', { name: 'Seçenekler (satır başına bir seçenek)' }).fill(values)
  }
  for (const [first, last, template] of [
    [3, 5, '4 + 4 + 4'],
    [6, 7, '6 + 6'],
    [8, 9, '6 + 6'],
  ]) {
    await pick('alan' + first)
    await pick('alan' + last, true)
    await click(template + ' sütun')
    await click('Seçime uygula')
  }
  await designer.getByText('Satır şablonları', { exact: false }).first().scrollIntoViewIfNeeded()
  await button(tools, 'Metin').scrollIntoViewIfNeeded()
  await designer
    .getByText('Form tasarımcısı', { exact: true })
    .evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await capture(designer, 'row-templates')
  await click('Formu dene')
  await checkRow(designer, true)
  await click('Tablet')
  await checkRow(designer, false)
  await click('Telefon')
  await checkRow(designer, true)
  await click('Düzenle')
  await commit(designer, 'Uygula', 'configureWorkflowNode')
  const fields = current().nodes.find((n) => n.type === 'form').config.fields
  assert.equal(fields[0].framed, true)
  assert.equal(fields[0].tabletSpan, 12)
  assert.equal(fields[1].phoneSpan, 6)
  assert.deepEqual(
    fields.slice(2).map((f) => f.widget),
    ['rating', 'range', 'stepper', 'buttons', 'switch', 'search', 'tags'],
  )
  await click('Daralt')
  await commit(designer, 'Yayımla', 'publish')
  await owner.bringToFront()
  await owner.setViewportSize({ width: 1440, height: 900 })
  await owner.reload()
  await button(owner, 'Süreç başlat — ' + name).click()
  await owner.locator('#field-subject').fill('Kurulum ziyareti')
  await owner.locator('#field-description').fill('Paketleme hattı')
  await owner.getByRole('radio', { name: '4 yıldız' }).press('Space')
  await owner.getByText('Hizmet puanı', { exact: true }).click()
  assert.ok(await owner.getByRole('radio', { name: '4 yıldız' }).isChecked())
  await owner.locator('#field-alan4').fill('80')
  await owner.locator('#field-alan5').fill('0.14')
  await button(owner, 'Kişi sayısı artır').click()
  assert.equal(await owner.locator('#field-alan5').inputValue(), '1.14')
  await owner.locator('#field-alan5').clear()
  await button(owner, 'Kişi sayısı artır').click()
  await owner.getByRole('radio', { name: 'Yerinde' }).press('Space')
  await owner.getByRole('switch').press('Space')
  await label(owner, 'Şube içinde ara').fill('izmir')
  await label(owner, 'Şube içinde ara').press('Enter')
  assert.equal(await owner.locator('#field-alan8').inputValue(), 'İzmir')
  await button(owner, 'Eğitim').click()
  await button(owner, 'Bakım').click()
  await button(owner, 'Bakım etiketini kaldır').click()
  await capture(owner, 'widget-form')
  await owner.setViewportSize({ width: 390, height: 844 })
  await checkRow(owner, true)
  assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.ok(await owner.locator('.form-layout').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  await capture(owner, 'widget-phone')
  await commit(owner, 'Talebi Oluştur', 'submitRequest')
  assert.deepEqual(state().requests.at(-1).formData, {
    subject: 'Kurulum ziyareti',
    description: 'Paketleme hattı',
    alan3: 4,
    alan4: 80,
    alan5: 1,
    alan6: 'Yerinde',
    alan7: 'yes',
    alan8: 'İzmir',
    alan9: '["Eğitim"]',
  })
  await button(owner, 'Talep listesine dön').click()
  const summary = owner.getByRole('region', { name: 'Gönderilen form bilgileri' })
  await summary.getByText('4 / 5', { exact: true }).waitFor()
  await summary.getByText('%80', { exact: true }).waitFor()
  await summary.getByText('Eğitim', { exact: true }).waitFor()
  console.log(
    'Designer tools passed: card drops, enlarged handles, named connections, row templates, responsive widths and seven editors.',
  )
}
