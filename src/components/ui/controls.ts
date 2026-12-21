/** Shared control styles — inputs per DESIGN.md §11 / preview.html `.inp`. */

const BASE =
  'w-full rounded-md border bg-(--surface) text-[13px] text-(--fg-1) placeholder:text-(--fg-4) focus:outline-none'

function stateClass(hasError: boolean): string {
  return hasError
    ? 'border-(--rejected) focus:border-(--rejected) focus:input-focus-ring-error'
    : 'border-(--border) focus:border-(--accent) focus:input-focus-ring'
}

export function inputClass(hasError = false): string {
  return `${BASE} ${stateClass(hasError)} h-[34px] px-2.5`
}

export function textareaClass(hasError = false): string {
  return `${BASE} ${stateClass(hasError)} min-h-[76px] resize-y px-3 py-2.5 leading-5`
}

export function selectClass(hasError = false): string {
  return `${BASE} ${stateClass(hasError)} h-[34px] appearance-none px-2.5 pr-8`
}

/** Number inputs: hide native spinners for a cleaner dark UI. */
export const NUMBER_INPUT_CLASS =
  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
