import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import {
  checkGrid,
  gridText,
  numeric,
  recalculate,
  validNumber,
  type GridColumn,
  type Row,
} from '../domain/grid'
import type { LookupOption } from '../domain/lookup'

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const pack = 'http://schemas.openxmlformats.org/package/2006/relationships'
const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s)
const escape = (v: string) =>
  Array.from(v).filter(c => c.charCodeAt(0) >= 32 || [9, 10, 13].includes(c.charCodeAt(0))).join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const letter = (i: number) => String.fromCharCode(65 + i)

// All user text, even leading '=', is stored as an inline string, never a formula.
export function workbook(columns: GridColumn[], rows: Row[]) {
  const cells = [columns.map((c) => c.key), ...rows.map((row) => columns.map((c) => row[c.key] ?? ''))]
  const data = cells
    .map(
      (row, r) =>
        '<row r="' +
        (r + 1) +
        '">' +
        row
          .map((v, i) => {
            const ref = letter(i) + (r + 1)
            return r && numeric(columns[i]) && validNumber(v)
              ? '<c r="' + ref + '"><v>' + v.replace(',', '.') + '</v></c>'
              : '<c r="' +
                  ref +
                  '" t="inlineStr"><is><t xml:space="preserve">' +
                  escape(v) +
                  '</t></is></c>'
          })
          .join('') +
        '</row>',
    )
    .join('')
  return zipSync({
    '[Content_Types].xml': xml(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    '_rels/.rels': xml(
      '<Relationships xmlns="' +
        pack +
        '"><Relationship Id="rId1" Type="' +
        rel +
        '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    'xl/workbook.xml': xml(
      '<workbook xmlns="' +
        main +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="IstraFlow" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': xml(
      '<Relationships xmlns="' +
        pack +
        '"><Relationship Id="rId1" Type="' +
        rel +
        '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/worksheets/sheet1.xml': xml(
      '<worksheet xmlns="' +
        main +
        '"><cols><col min="1" max="' +
        columns.length +
        '" width="20" customWidth="1"/></cols><sheetData>' +
        data +
        '</sheetData></worksheet>',
    ),
  })
}

export function downloadGrid(columns: GridColumn[], rows: Row[]) {
  const bytes = new Uint8Array(workbook(columns, rows))
  const url = URL.createObjectURL(
    new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.download = 'IstraFlow.xlsx'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export async function importGrid(file: File, columns: GridColumn[], options?: LookupOption[], resolve?: (text:string)=>Promise<LookupOption[]>) {
  const fail = (): never => {
    throw new Error('Tek sayfalık .xlsx şablonunu kullanın. Formül yerine hücre değerlerini aktarın.')
  }
  if (file.size > 1024 * 1024 || !/\.xlsx$/i.test(file.name)) fail()
  let size = 0
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (e) => {
      if (/^xl\/worksheets\/sheet\d+\.xml$/.test(e.name) && !e.name.endsWith('/sheet1.xml')) fail()
      if (!['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml'].includes(e.name)) return false
      size += e.originalSize
      if (size > 2 * 1024 * 1024) fail()
      return true
    },
  })
  function parse(name: string) {
    if (!files[name]) fail()
    const text = strFromU8(files[name])
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) fail()
    const doc = new DOMParser().parseFromString(text, 'application/xml')
    if (doc.querySelector('parsererror,f')) fail()
    return doc
  }
  const shared = files['xl/sharedStrings.xml']
    ? Array.from(parse('xl/sharedStrings.xml').querySelectorAll('si'), (s) => s.textContent ?? '')
    : []
  const rows = Array.from(parse('xl/worksheets/sheet1.xml').querySelectorAll('sheetData row'))
  if (!rows.length || rows.length > 101) fail()
  const table = rows.map((tr) => {
    const result: string[] = []
    for (const cell of tr.querySelectorAll('c')) {
      const ref = cell.getAttribute('r') ?? ''
      const type = cell.getAttribute('t')
      const raw = cell.querySelector('v')?.textContent ?? ''
      const value =
        type === 's'
          ? shared[Number(raw)]
          : type === 'inlineStr'
            ? (cell.querySelector('is')?.textContent ?? '')
            : raw
      if (value === '') continue
      if (typeof value !== 'string' || !/^[A-T]\d+$/.test(ref) || type === 'e') fail()
      const i = ref.charCodeAt(0) - 65
      if (i >= columns.length || result[i] !== undefined) fail()
      result[i] = value
    }
    return result
  })
  if (columns.some((c, i) => table[0][i] !== c.key))
    throw new Error('Başlıklar bu tabloyla eşleşmiyor. Excel indir ile şablonu alın.')
  const imported = table
    .slice(1)
    .filter((row) => row.some(Boolean))
    .map((data) => {
      const row: Row = {}
      columns.forEach((c, i) => {
        if (c.type === 'formula' || c.bind) return
        let v = data[i] ?? ''
        if (c.type === 'date' && /^\d{1,6}$/.test(v))
          v = new Date((Number(v) - 25569) * 86400000).toISOString().slice(0, 10)
        if (c.type === 'checkbox')
          v = ['1', 'true', 'evet', 'yes'].includes(v.toLowerCase()) ? 'yes' : v === '0' ? '' : v
        row[c.key] = v
      })
      return row
    })
  if (!imported.length) throw new Error('Aktarılacak satır yok.')
  const list=resolve?await resolve(gridText(imported)):options??[]
  return checkGrid(columns, gridText(imported.map(row=>recalculate(columns,row,list))), list)
}
