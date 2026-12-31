import PDFDocument from 'pdfkit'
import { createRequire } from 'node:module'
import { workbook } from '../src/lib/workbook.ts'
import type { GridColumn } from '../src/domain/grid.ts'
import type { ResultTable } from '../src/domain/board.ts'

export function excel(table: ResultTable) {
  const cols: GridColumn[] = table.headings.map((label, i) => ({
    label,
    key: 'c' + i,
    type: table.rows.some((row) => typeof row[i] === 'number') ? 'number' : 'text',
  }))
  const rows = table.rows.map((row) => Object.fromEntries(cols.map((col, i) => [col.key, String(row[i])])))
  return Buffer.from(workbook(cols, rows, table.headings))
}

const font = createRequire(import.meta.url).resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')
export function pdf(title: string, table: ResultTable) {
  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    size: 'A4',
    layout: 'landscape',
    info: { Title: title },
  })
  const chunks: Buffer[] = []
  const out = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  doc.font(font)
  const numbers = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 })
  function cell(value: string | number) {
    return typeof value === 'number' ? numbers.format(value) : value.replace(/[\r\n\t]+/g, ' ')
  }
  let page = 0
  // Repeat row numbers and headers across horizontal and vertical page breaks.
  for (let start = 0; start < table.headings.length; start += 5) {
    const headers = ['#', ...table.headings.slice(start, start + 5).map(cell)]
    const width = 740 / (headers.length - 1)
    let y = 0
    function row(data: string[], head = false) {
      doc.fontSize(9)
      const height = Math.max(
        22,
        ...data.map((s, i) => doc.heightOfString(s, { width: (i ? width : 36) - 10 }) + 10),
      )
      if (!head && y + height > 555) {
        newPage()
        doc.fontSize(9)
      }
      if (head) doc.rect(32, y, 776, height).fill('#EDEEF7')
      doc.fillColor('#202436')
      data.forEach((s, i) =>
        doc.text(s, 37 + (i ? 36 + width * (i - 1) : 0), y + 5, { width: (i ? width : 36) - 10 }),
      )
      y += height
      doc.moveTo(32, y).lineTo(808, y).strokeColor('#DFE2EB').stroke()
    }
    function newPage() {
      doc.addPage()
      doc.fillColor('#3847B2').fontSize(11).text('IstraFlow', 32, 23)
      doc.fillColor('#202436').fontSize(15).text(cell(title), 32, 45, { width: 774 })
      y = doc.y + 12
      doc
        .fontSize(9)
        .text(
          'Sayfa ' +
            ++page +
            '   /   ' +
            table.sample +
            ' kayıt' +
            (table.limit ? '   /   SQL sınırı ' + table.limit : ''),
          32,
          570,
        )
      row(headers, true)
    }
    newPage()
    table.rows.forEach((r, i) => row([String(i + 1), ...r.slice(start, start + 5).map(cell)]))
  }
  doc.end()
  return out
}
