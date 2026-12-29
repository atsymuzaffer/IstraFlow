import { strToU8, zipSync } from 'fflate'
import { numeric, validNumber, type GridColumn, type Row } from '../domain/grid.ts'

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const pack = 'http://schemas.openxmlformats.org/package/2006/relationships'
const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s)
const escape = (v: string) =>
  Array.from(v)
    .filter((c) => c.charCodeAt(0) >= 32 || [9, 10, 13].includes(c.charCodeAt(0)))
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const letter = (i: number) => String.fromCharCode(65 + i)

// All user text, even leading '=', is stored as an inline string, never a formula.
export function workbook(columns: GridColumn[], rows: Row[], headings?: string[]) {
  const cells = [
    headings ?? columns.map((c) => c.key),
    ...rows.map((row) => columns.map((c) => row[c.key] ?? '')),
  ]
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
              : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + escape(v) + '</t></is></c>'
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
