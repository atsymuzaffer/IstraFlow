import { toNumber } from '../domain/engine'
import type { Request } from '../domain/types'

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** Primary list-row title: the request's product name, with sane fallbacks. */
export function requestTitle(request: Request): string {
  return (
    text(request.title) ??
    text(request.formData.product) ??
    text(request.formData.description) ??
    `Talep #${request.id.slice(-6)}`
  )
}

/** Numeric `total` from formData when present and finite. */
export function requestTotal(request: Request): number | null {
  return toNumber(request.formData.total)
}
