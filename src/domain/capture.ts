import type { FormField } from './types.ts'

export type Point = [number, number]
export type Ink = Point[][]
export const maxPoints = 360
export function strokes(value: string): Ink {
  if (!value || value.length > 4096) return []
  try {
    const lines: unknown = JSON.parse(value)
    if (!Array.isArray(lines) || lines.length > 48) return []
    let count = 0
    for (const line of lines) {
      if (!Array.isArray(line) || line.length < 2) return []
      count += line.length
      if (count > maxPoints) return []
      for (const p of line) {
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          !p.every(Number.isInteger) ||
          p[0] < 0 ||
          p[0] > 400 ||
          p[1] < 0 ||
          p[1] > 144
        )
          return []
      }
    }
    return lines
  } catch {
    return []
  }
}
export function captureIssue(field: FormField, value: string) {
  if (
    field.widget === 'signature' &&
    !strokes(value).some((line) => line.some(([x, y]) => Math.hypot(x - line[0][0], y - line[0][1]) > 4))
  )
    return field.label + ' için imza çizin.'
  if (
    field.widget === 'attachment' &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  )
    return field.label + ' için dosya seçin.'
  if (field.widget === 'scan' && value.length > 1024) return field.label + ' en fazla 1024 karakter olmalı.'
}
export function privateCapture(f: FormField) {
  return f.widget === 'attachment' || f.widget === 'signature'
}
