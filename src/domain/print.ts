import type { FormField } from './types.ts'

export type PrintBlock = {
  kind: 'heading' | 'text' | 'field' | 'line' | 'meta'
  value: string
  half: boolean
}
export type PrintLayout = { title: string; blocks: PrintBlock[] }
export function defaultLayout(title: string, fields: FormField[]): PrintLayout {
  return {
    title,
    blocks: [
      { kind: 'meta', value: '', half: false },
      ...fields.map((f) => ({ kind: 'field' as const, value: f.key, half: false })),
    ],
  }
}
