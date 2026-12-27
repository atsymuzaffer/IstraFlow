import type { InputHTMLAttributes } from 'react'
import { formatMasked } from '../../domain/structuredInput'

export function MaskedInput({
  mask,
  onChange,
  placeholder,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { mask: string }) {
  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      placeholder={placeholder || mask}
      onKeyDown={(e) => {
        const input = e.currentTarget
        const pos = input.selectionStart
        if (pos === null || pos !== input.selectionEnd) return
        // Delete the neighbouring digit even if the caret sits by a separator.
        if (e.key === 'Backspace') {
          const before = input.value.slice(0, pos).replace(/\D+$/, '')
          if (before && before.length < pos) input.setSelectionRange(before.length - 1, pos)
        } else if (e.key === 'Delete') {
          const next = input.value.slice(pos).search(/\d/)
          if (next > 0) input.setSelectionRange(pos, pos + next + 1)
        }
      }}
      onChange={(e) => {
        const input = e.currentTarget
        const before = input.value.slice(0, input.selectionStart ?? input.value.length)
        const caret = formatMasked(mask, before).length
        input.value = formatMasked(mask, input.value)
        input.setSelectionRange(caret, caret)
        onChange?.(e)
      }}
    />
  )
}
