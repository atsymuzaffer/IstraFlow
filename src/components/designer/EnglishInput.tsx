import { inputClass } from '../ui/controls'
export function EnglishInput({
  label,
  value,
  change,
  fallback,
  max = 48,
}: {
  label: string
  value?: string
  change: (v: string | undefined) => void
  fallback?: string
  max?: number
}) {
  return (
    <label className="grid gap-1 text-xs text-(--fg-2)">
      {label}
      <input
        lang="en"
        className={inputClass()}
        maxLength={max}
        value={value ?? ''}
        placeholder={fallback}
        onChange={(e) => change(e.target.value || undefined)}
      />
    </label>
  )
}
