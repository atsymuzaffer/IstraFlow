// Workflow Designer verification: seeded rendering, anatomy, interactions,
// service persistence, keyboard deletion and 1280px usability.
// Usage: node scripts/verify-designer.mjs [baseUrl]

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
await page.waitForSelector('.react-flow__node')
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(400)

async function domainState() {
  return page.evaluate(() => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw ? JSON.parse(raw).state : null
  })
}

async function workflow() {
  return (await domainState())?.workflows[0]
}

async function closeInspectorIfOpen() {
  const close = page.getByRole('button', { name: 'Yapılandırma panelini kapat' })
  if (await close.count()) await close.click()
}

async function mouseDrag(x, y, targetX, targetY, steps) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(targetX, targetY, { steps })
  await page.mouse.up()
}

function centerOf(box) {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function dragBy(locator, dx, dy) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('drag target has no bounding box')
  const center = centerOf(box)
  await mouseDrag(center.x, center.y, center.x + dx, center.y + dy, 10)
}

async function connectHandles(sourceLocator, targetLocator) {
  const source = await sourceLocator.boundingBox()
  const target = await targetLocator.boundingBox()
  if (!source || !target) throw new Error('connection handle has no bounding box')
  const sourceCenter = centerOf(source)
  const targetCenter = centerOf(target)
  await mouseDrag(sourceCenter.x, sourceCenter.y, targetCenter.x, targetCenter.y, 12)
}

// --- Seeded graph rendering and node anatomy ------------------------------
const initialWorkflow = await workflow()
check(
  'seed node order',
  initialWorkflow.nodes.map((node) => node.id),
  [
    'n-start',
    'n-form',
    'n-condition',
    'n-approval-manager',
    'n-approval-finance',
    'n-approval-manager-low',
    'n-end',
  ],
)
check('seed node count', initialWorkflow.nodes.length, 7)
check('seed edge count', initialWorkflow.edges.length, 7)
check(
  'condition branch keys',
  initialWorkflow.edges
    .filter((edge) => edge.sourceNodeId === 'n-condition')
    .map((edge) => edge.label),
  ['match', 'otherwise'],
)

const initial = await page.evaluate(() => {
  const q = (selector) => document.querySelector(selector)
  const rect = (el) => {
    const r = el?.getBoundingClientRect()
    return r
      ? { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }
      : null
  }
  const form = q('.react-flow__node-form')
  const condition = q('.react-flow__node-condition')
  const start = q('.react-flow__node-start')
  const firstPath = q('.react-flow__edge-path')
  const backgroundPattern = q('.react-flow__background pattern')
  const backgroundDot = q('.react-flow__background circle')
  const controls = q('.workflow-canvas-controls')
  const palette = q('.workflow-node-rail')
  const canvas = q('.workflow-designer-canvas')
  const cs = (el, prop) => (el ? getComputedStyle(el)[prop] : null)
  return {
    renderedNodes: document.querySelectorAll('.react-flow__node').length,
    renderedEdges: document.querySelectorAll('.react-flow__edge').length,
    typeCounts: {
      start: document.querySelectorAll('.react-flow__node-start').length,
      form: document.querySelectorAll('.react-flow__node-form').length,
      condition: document.querySelectorAll('.react-flow__node-condition').length,
      approval: document.querySelectorAll('.react-flow__node-approval').length,
      end: document.querySelectorAll('.react-flow__node-end').length,
    },
    formWidth: rect(form)?.width,
    conditionWidth: rect(condition)?.width,
    conditionHeight: rect(condition)?.height,
    pillHeight: rect(start)?.height,
    pillRadius: cs(start?.querySelector('.workflow-node-pill'), 'borderTopLeftRadius'),
    pillMinWidth: cs(start?.querySelector('.workflow-node-pill'), 'minWidth'),
    dotGridColor: backgroundDot ? getComputedStyle(backgroundDot).fill : null,
    dotGridGap: backgroundPattern?.getAttribute('width'),
    cardTitleSize: cs(form?.querySelector('.workflow-node-title'), 'fontSize'),
    cardSummarySize: cs(form?.querySelector('.workflow-node-summary'), 'fontSize'),
    typeLabelSize: cs(form?.querySelector('.workflow-node-type'), 'fontSize'),
    formAccent: cs(form?.querySelector('.workflow-node-type'), 'color'),
    conditionAccent: cs(condition?.querySelector('.workflow-node-type'), 'color'),
    handles: [...document.querySelectorAll('.react-flow__handle')].map((handle) => ({
      width: handle.getBoundingClientRect().width,
      height: handle.getBoundingClientRect().height,
      borderWidth: getComputedStyle(handle).borderTopWidth,
      background: getComputedStyle(handle).backgroundColor,
    })),
    edgeStroke: cs(firstPath, 'stroke'),
    edgeWidth: cs(firstPath, 'strokeWidth'),
    arrowMarker: firstPath?.getAttribute('marker-end') ?? '',
    markerCount: document.querySelectorAll('marker').length,
    branchLabels: [...document.querySelectorAll('.workflow-edge-label')].map((el) =>
      el.textContent.trim(),
    ),
    paletteButtons: document.querySelectorAll('.workflow-palette-button').length,
    paletteTooltips: document.querySelectorAll('.workflow-palette-tooltip').length,
    controlsVisible: !!controls,
    paletteVisible: !!palette,
    controlsBottomLeft: (() => {
      const c = rect(controls)
      const host = rect(canvas)
      return !!c && !!host && c.x - host.x < 24 && host.bottom - c.bottom < 24
    })(),
    paletteTopLeft: (() => {
      const p = rect(palette)
      const host = rect(canvas)
      return !!p && !!host && p.x - host.x < 24 && p.y - host.y < 24
    })(),
    zoomText: q('.workflow-canvas-zoom')?.textContent,
  }
})

check('rendered node count', initial.renderedNodes, 7)
check('rendered edge count', initial.renderedEdges, 7)
check('rendered node type counts', initial.typeCounts, {
  start: 1,
  form: 1,
  condition: 1,
  approval: 3,
  end: 1,
})
check('form card width', Math.round(initial.formWidth), 216)
check('condition card width', Math.round(initial.conditionWidth), 216)
check('condition card height', Math.round(initial.conditionHeight), 86)
check('start pill height', Math.round(initial.pillHeight), 32)
check('start pill radius', initial.pillRadius, '999px')
check('start pill minimum width', initial.pillMinWidth, '120px')
check('dot grid color strength', initial.dotGridColor, 'color(srgb 0.152941 0.152941 0.164706 / 0.55)')
check('dot grid spacing', initial.dotGridGap, '24')
check('node title type size', initial.cardTitleSize, '14px')
check('node summary type size', initial.cardSummarySize, '12px')
check('node type label size', initial.typeLabelSize, '11px')
check('form type accent', initial.formAccent, 'rgb(59, 130, 246)')
check('condition type accent', initial.conditionAccent, 'rgb(245, 158, 11)')
check('handle count', initial.handles.length, 13)
checkTrue(
  'handle anatomy',
  initial.handles.every(
    (handle) =>
      Math.round(handle.width) === 8 &&
      Math.round(handle.height) === 8 &&
      (handle.borderWidth === '1.5px' || handle.borderWidth === '1px') &&
      handle.background === 'rgb(24, 24, 27)',
  ),
  JSON.stringify(initial.handles.slice(0, 3)),
)
check('edge stroke color', initial.edgeStroke, 'rgb(82, 82, 91)')
check('edge stroke width', initial.edgeWidth, '1.75px')
checkTrue('directional arrow marker', initial.arrowMarker.includes('arrowclosed'))
checkTrue('arrow marker defs rendered', initial.markerCount > 0, `${initial.markerCount}`)
check('turkish branch labels', initial.branchLabels, [
  '10.000 ₺ ve üzeri',
  '10.000 ₺ altı',
])
check('palette button count', initial.paletteButtons, 5)
check('palette tooltip count', initial.paletteTooltips, 5)
checkTrue('zoom controls visible', initial.controlsVisible)
checkTrue('node palette visible', initial.paletteVisible)
checkTrue('zoom controls bottom-left', initial.controlsBottomLeft)
checkTrue('node palette top-left', initial.paletteTopLeft)
check('initial zoom label', initial.zoomText, '%100')

// --- Selection and contextual node details --------------------------------
await page.locator('.react-flow__node[data-id="n-form"]').click()
await page.waitForSelector('.workflow-node-inspector')
const selection = await page.evaluate(() => {
  const card = document.querySelector('.react-flow__node-form .workflow-node-card')
  const style = card ? getComputedStyle(card) : null
  return {
    borderColor: style?.borderTopColor,
    borderWidth: style?.borderTopWidth,
    heading: document.querySelector('.workflow-node-inspector h2')?.textContent,
    type: document.querySelector('.workflow-node-inspector header p, .workflow-node-inspector div p')
      ?.textContent,
  }
})
check('selected node border color', selection.borderColor, 'rgb(99, 102, 241)')
checkTrue(
  'selected node border width',
  selection.borderWidth === '1.5px' || selection.borderWidth === '1px',
  selection.borderWidth,
)
check('inspector node title', selection.heading, 'Satın Alma Talep Formu')
checkTrue('inspector open', await page.locator('.workflow-node-inspector').isVisible())
checkTrue(
  'inspector exposes node configuration controls',
  (await page.locator('.workflow-node-inspector input, .workflow-node-inspector select, .workflow-node-inspector textarea').count()) > 0,
)
await closeInspectorIfOpen()
checkTrue(
  'inspector close control works',
  (await page.locator('.workflow-node-inspector').count()) === 0,
)

// --- Zoom controls ---------------------------------------------------------
await page.getByRole('button', { name: 'Uzaklaştır' }).click()
await page.waitForTimeout(80)
check('zoom out label', await page.locator('.workflow-canvas-zoom').textContent(), '%83')
for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Uzaklaştır' }).click()
await page.waitForTimeout(100)
check('minimum zoom clamped', await page.locator('.workflow-canvas-zoom').textContent(), '%50')
await page.getByRole('button', { name: 'Görünümü sığdır' }).click()
await page.waitForTimeout(200)
check('fit view restores zoom', await page.locator('.workflow-canvas-zoom').textContent(), '%100')

// --- Node dragging persists through the service layer ----------------------
const beforeDrag = (await workflow()).nodes.find((node) => node.id === 'n-form').position
await dragBy(page.locator('.react-flow__node[data-id="n-form"]'), 80, 40)
await page.waitForTimeout(250)
const afterDrag = (await workflow()).nodes.find((node) => node.id === 'n-form').position
checkTrue(
  'node drag writes position to service state',
  afterDrag.x > beforeDrag.x + 40 && afterDrag.y > beforeDrag.y + 20,
  `${JSON.stringify(beforeDrag)} -> ${JSON.stringify(afterDrag)}`,
)
await closeInspectorIfOpen()

// --- Palette click-to-add ---------------------------------------------------
for (const [label, type] of [
  ['Başlangıç', 'start'],
  ['Form', 'form'],
  ['Koşul', 'condition'],
  ['Onay', 'approval'],
]) {
  const before = await workflow()
  const beforeIds = new Set(before.nodes.map((node) => node.id))
  await page.getByRole('button', { name: `${label} düğümü ekle` }).click()
  await page.waitForFunction((count) => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw && JSON.parse(raw).state.workflows[0].nodes.length === count + 1
  }, before.nodes.length)
  const afterAdd = await workflow()
  const added = afterAdd.nodes.find((node) => !beforeIds.has(node.id))
  check(`palette adds ${type} node type`, added?.type, type)
  await closeInspectorIfOpen()
  await page.locator(`.react-flow__node[data-id="${added.id}"]`).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Delete')
  await page.waitForFunction((count) => {
    const raw = localStorage.getItem('istraflow:state:v1')
    return raw && JSON.parse(raw).state.workflows[0].nodes.length === count
  }, before.nodes.length)
}

await page.getByRole('button', { name: 'Bitiş düğümü ekle' }).click()
await page.waitForFunction(() => {
  const raw = localStorage.getItem('istraflow:state:v1')
  return raw && JSON.parse(raw).state.workflows[0].nodes.length === 8
})
const withAddedNode = await workflow()
const addedNode = withAddedNode.nodes.find((node) => node.id.startsWith('node-'))
check('palette adds end node type', addedNode?.type, 'end')
checkTrue(
  'added node selected with inspector',
  await page.locator('.workflow-node-inspector').isVisible(),
)
checkTrue(
  'add node success feedback',
  await page.getByText('Bitiş düğümü eklendi.').isVisible(),
)
await closeInspectorIfOpen()

// --- Connection creation writes a real domain edge --------------------------
await connectHandles(
  page.locator('.react-flow__node[data-id="n-approval-manager-low"] .react-flow__handle-right'),
  page.locator(`.react-flow__node[data-id="${addedNode.id}"] .react-flow__handle-left`),
)
await page.waitForFunction(() => {
  const raw = localStorage.getItem('istraflow:state:v1')
  return raw && JSON.parse(raw).state.workflows[0].edges.length === 8
})
const afterConnect = await workflow()
const newEdge = afterConnect.edges.find((edge) => edge.targetNodeId === addedNode.id)
check('new edge source', newEdge?.sourceNodeId, 'n-approval-manager-low')
check('new edge target', newEdge?.targetNodeId, addedNode.id)
checkTrue(
  'new edge rendered',
  (await page.locator(`.react-flow__edge[data-id="${newEdge.id}"]`).count()) === 1,
)

// --- Invalid duplicate connection is rejected with Turkish feedback ---------
await connectHandles(
  page.locator('.react-flow__node[data-id="n-approval-manager-low"] .react-flow__handle-right'),
  page.locator('.react-flow__node[data-id="n-end"] .react-flow__handle-left'),
)
await page.waitForSelector('text=Bu iki düğüm arasında zaten bir bağlantı var.')
const afterDuplicate = await workflow()
check('duplicate edge rejected', afterDuplicate.edges.length, 8)
checkTrue(
  'duplicate feedback is visible',
  await page.getByText('Bu iki düğüm arasında zaten bir bağlantı var.').isVisible(),
)

// --- Keyboard-accessible edge and node deletion -----------------------------
const newEdgeLocator = page.locator(`.react-flow__edge[data-id="${newEdge.id}"]`)
await newEdgeLocator.focus()
await page.keyboard.press('Enter')
const selectedEdgeStyle = await page.evaluate((edgeId) => {
  const path = document.querySelector(
    `.react-flow__edge[data-id="${edgeId}"] .react-flow__edge-path`,
  )
  const style = path ? getComputedStyle(path) : null
  return { stroke: style?.stroke, width: style?.strokeWidth }
}, newEdge.id)
check('selected edge stroke color', selectedEdgeStyle.stroke, 'rgb(99, 102, 241)')
check('selected edge stroke width', selectedEdgeStyle.width, '2px')
await page.keyboard.press('Delete')
await page.waitForFunction((edgeId) => {
  const raw = localStorage.getItem('istraflow:state:v1')
  if (!raw) return false
  const edges = JSON.parse(raw).state.workflows[0].edges
  return edges.length === 7 && !edges.some((edge) => edge.id === edgeId)
}, newEdge.id)
await page.waitForFunction(
  (edgeId) => !document.querySelector(`.react-flow__edge[data-id="${edgeId}"]`),
  newEdge.id,
)
check('keyboard-deleted edge removed from canvas', await newEdgeLocator.count(), 0)

const addedNodeLocator = page.locator(`.react-flow__node[data-id="${addedNode.id}"]`)
await addedNodeLocator.focus()
await page.keyboard.press('Enter')
await page.keyboard.press('Delete')
await page.waitForFunction((nodeId) => {
  const raw = localStorage.getItem('istraflow:state:v1')
  if (!raw) return false
  const workflow = JSON.parse(raw).state.workflows[0]
  return (
    workflow.nodes.length === 7 &&
    !workflow.nodes.some((node) => node.id === nodeId) &&
    workflow.edges.length === 7
  )
}, addedNode.id)
await page.waitForFunction(
  (nodeId) => !document.querySelector(`.react-flow__node[data-id="${nodeId}"]`),
  addedNode.id,
)
check('keyboard-deleted node removed from canvas', await addedNodeLocator.count(), 0)

// --- Persistence after refresh ----------------------------------------------
const persistedBeforeReload = (await workflow()).nodes.find((node) => node.id === 'n-form').position
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(300)
const reloadedWorkflow = await workflow()
check('graph node count persisted', reloadedWorkflow.nodes.length, 7)
check('graph edge count persisted', reloadedWorkflow.edges.length, 7)
check(
  'dragged position persisted after refresh',
  reloadedWorkflow.nodes.find((node) => node.id === 'n-form').position,
  persistedBeforeReload,
)

// --- 1280px usability --------------------------------------------------------
await page.setViewportSize({ width: 1280, height: 720 })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(400)
const compact = await page.evaluate(() => {
  const canvas = document.querySelector('.workflow-designer-canvas').getBoundingClientRect()
  const controls = document.querySelector('.workflow-canvas-controls').getBoundingClientRect()
  const palette = document.querySelector('.workflow-node-rail').getBoundingClientRect()
  const nodes = [...document.querySelectorAll('.react-flow__node')].map((node) =>
    node.getBoundingClientRect(),
  )
  return {
    controlsVisible:
      controls.left >= canvas.left && controls.bottom <= canvas.bottom && controls.width > 0,
    paletteVisible:
      palette.left >= canvas.left && palette.top >= canvas.top && palette.width > 0,
    nodesInsideCanvas: nodes.every(
      (rect) =>
        rect.left >= canvas.left &&
        rect.right <= canvas.right &&
        rect.top >= canvas.top &&
        rect.bottom <= canvas.bottom,
    ),
    zoomText: document.querySelector('.workflow-canvas-zoom')?.textContent,
  }
})
checkTrue('1280 zoom controls usable', compact.controlsVisible)
checkTrue('1280 palette usable', compact.paletteVisible)
checkTrue('1280 graph fits canvas', compact.nodesInsideCanvas)
checkTrue(
  '1280 fit zoom usable',
  Number.parseInt(compact.zoomText?.replace('%', '') ?? '0', 10) >= 50 &&
    Number.parseInt(compact.zoomText?.replace('%', '') ?? '0', 10) <= 100,
  compact.zoomText,
)

// --- <1024px canvas controls, minimap, validation, and horizontal node rail ---
await page.setViewportSize({ width: 900, height: 700 })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(400)
const narrowCanvas = await page.evaluate(() => {
  const rectOf = (selector) => document.querySelector(selector)?.getBoundingClientRect() ?? null
  const canvas = rectOf('.workflow-designer-canvas')
  const palette = rectOf('.workflow-node-rail')
  const controls = rectOf('.workflow-canvas-controls')
  const minimap = rectOf('.react-flow__minimap')
  const validation = rectOf('.workflow-validation-panel')
  const overlaps = (a, b) =>
    !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  return {
    paletteDirection: getComputedStyle(document.querySelector('.workflow-node-rail')).flexDirection,
    paletteHorizontal: palette && palette.width > palette.height,
    palettePinnedBottom:
      palette && canvas && palette.bottom <= canvas.bottom && palette.bottom >= canvas.bottom - 72,
    paletteCentered:
      palette && canvas &&
      Math.abs((palette.left + palette.right) / 2 - (canvas.left + canvas.right) / 2) < 120,
    controlsVisible: controls && canvas && controls.bottom <= canvas.bottom && controls.width > 0,
    minimapVisible: minimap && canvas && minimap.bottom <= canvas.bottom && minimap.width > 0,
    validationVisible:
      validation && canvas && validation.bottom <= canvas.bottom && validation.width > 0,
    paletteClear:
      !overlaps(palette, controls) && !overlaps(palette, minimap) && !overlaps(palette, validation),
  }
})
check('narrow node rail direction', narrowCanvas.paletteDirection, 'row')
checkTrue('narrow node rail is horizontal', narrowCanvas.paletteHorizontal)
checkTrue('narrow node rail pinned to canvas bottom', narrowCanvas.palettePinnedBottom)
checkTrue('narrow node rail centered', narrowCanvas.paletteCentered)
checkTrue('narrow zoom controls remain reachable', narrowCanvas.controlsVisible)
checkTrue('narrow minimap remains reachable', narrowCanvas.minimapVisible)
checkTrue('narrow validation remains visible', narrowCanvas.validationVisible)
checkTrue('narrow floating canvas controls do not overlap', narrowCanvas.paletteClear)

// --- Phone-width canvas controls remain reachable without overlap ------------
await page.setViewportSize({ width: 390, height: 700 })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.react-flow__node')
await page.waitForTimeout(400)
const phoneCanvas = await page.evaluate(() => {
  const rectOf = (selector) => document.querySelector(selector)?.getBoundingClientRect() ?? null
  const canvas = rectOf('.workflow-designer-canvas')
  const palette = rectOf('.workflow-node-rail')
  const controls = rectOf('.workflow-canvas-controls')
  const minimap = rectOf('.react-flow__minimap')
  const validation = rectOf('.workflow-validation-panel')
  const overlaps = (a, b) =>
    !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  const insideCanvas = (rect) =>
    !!rect && !!canvas && rect.left >= canvas.left && rect.right <= canvas.right &&
      rect.top >= canvas.top && rect.bottom <= canvas.bottom
  return {
    paletteVisible: insideCanvas(palette),
    controlsVisible: insideCanvas(controls),
    minimapVisible: insideCanvas(minimap),
    validationVisible: insideCanvas(validation),
    controlsClear:
      !overlaps(palette, controls) && !overlaps(palette, minimap) &&
      !overlaps(palette, validation) && !overlaps(controls, minimap),
    paletteBox: palette && { x: palette.x, y: palette.y, width: palette.width, height: palette.height },
    minimapBox: minimap && { x: minimap.x, y: minimap.y, width: minimap.width, height: minimap.height },
  }
})
checkTrue('phone node rail remains reachable', phoneCanvas.paletteVisible)
checkTrue('phone zoom controls remain reachable', phoneCanvas.controlsVisible)
checkTrue('phone minimap remains reachable', phoneCanvas.minimapVisible)
checkTrue('phone validation remains visible', phoneCanvas.validationVisible)
checkTrue(
  'phone floating canvas controls do not overlap',
  phoneCanvas.controlsClear,
  JSON.stringify({ palette: phoneCanvas.paletteBox, minimap: phoneCanvas.minimapBox }),
)

// --- Polished empty canvas state ----------------------------------------------
await page.evaluate(() => {
  const raw = localStorage.getItem('istraflow:state:v1')
  const envelope = JSON.parse(raw)
  envelope.state.workflows[0].nodes = []
  envelope.state.workflows[0].edges = []
  localStorage.setItem('istraflow:state:v1', JSON.stringify(envelope))
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.workflow-designer-canvas')
checkTrue(
  'empty canvas guidance visible',
  await page.getByText('Tuval boş; ilk düğümü ekleyerek akışı yeniden kurun.').isVisible(),
)
const emptyCanvasRegion = page.getByRole('region', { name: 'Boş tuval' })
const emptyCanvasCta = emptyCanvasRegion.getByRole('button', { name: 'Başlangıç düğümü ekle' })
checkTrue('empty canvas region visible', await emptyCanvasRegion.isVisible())
checkTrue('empty canvas CTA visible', await emptyCanvasCta.isVisible())
await emptyCanvasCta.click()
await page.waitForFunction(() => {
  const raw = localStorage.getItem('istraflow:state:v1')
  return raw && JSON.parse(raw).state.workflows[0].nodes.length === 1
})
check(
  'empty canvas CTA adds start node',
  (await workflow()).nodes[0]?.type,
  'start',
)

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
