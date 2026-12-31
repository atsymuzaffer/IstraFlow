export interface ReportSource {
  id: string
  title: string
  columns: { key: string; title: string }[]
  limit?: number
}
export const comparisons = {
  eq: 'Eşit',
  contains: 'İçerir',
  gt: 'Büyük',
  gte: 'En az',
  lt: 'Küçük',
  lte: 'En fazla',
}
export interface ReportParameter {
  column: string
  operator: keyof typeof comparisons
  label: string
  value: string
  required: boolean
}
export interface CardSpec {
  id: string
  title: string
  source: string
  kind: 'number' | 'bars' | 'table' | 'pivot'
  cross?: string
  parameters?: ReportParameter[]
  columns: string[]
  group: string
  metric: 'rows' | 'sum' | 'average'
  value: string
  filter: string
  phrase: string
  sort: string
  descending: boolean
  wide: boolean
}
export interface Board {
  version: number
  cards: CardSpec[]
  sources: ReportSource[]
}
export type ResultTable = { headings: string[]; rows: (string | number)[][]; sample: number; limit?: number }
export const metrics = { rows: 'Kayıt sayısı', sum: 'Toplam', average: 'Ortalama' }
export const visuals = { number: 'Gösterge', bars: 'Çubuk grafik', table: 'Tablo', pivot: 'Pivot tablo' }
export const summary: ReportSource = {
  id: 'summary',
  title: 'Süreç özeti',
  columns: Object.entries({
    name: 'Süreç',
    version: 'Sürüm',
    total: 'Başvuru',
    open: 'Açık',
    approved: 'Onay',
    rejected: 'Ret',
    failed: 'Hata',
    cancelled: 'İptal',
    late: 'Geciken',
    averageMinutes: 'Ortalama dakika',
  }).map(([key, title]) => ({ key, title })),
}
export function newCard(source: ReportSource, id: string): CardSpec {
  return {
    id,
    title: source.title,
    source: source.id,
    kind: 'table',
    columns: source.columns.map((c) => c.key),
    group: source.columns[0].key,
    cross: source.columns[1]?.key ?? '',
    parameters: [],
    metric: 'rows',
    value: '',
    filter: '',
    phrase: '',
    sort: '',
    descending: false,
    wide: true,
  }
}
