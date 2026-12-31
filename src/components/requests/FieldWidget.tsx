import { Decimal } from 'decimal.js'
import { useState } from 'react'
import { Check, Minus, Plus, Star, X } from 'lucide-react'
import { selections } from '../../domain/fields'
import type { LookupOption } from '../../domain/lookup'
import type { FormField } from '../../domain/types'
import { Button } from '../ui/Button'
import { inputClass, NUMBER_INPUT_CLASS } from '../ui/controls'

interface WidgetProps {
  field: FormField
  options?: LookupOption[]
  id: string
  value: string
  invalid?: boolean
  describedBy?: string
  onChange: (value: string) => void
}

// Only the selected option's key goes into the form. Search text stays local
// even when the options come from a parameterized SQL lookup.
function FilteredChoices({ field, id, value, options, invalid, describedBy, onChange }: WidgetProps) {
  const [query, search] = useState('')
  const tags = field.widget === 'tags'
  const all = options ?? (field.choices ?? []).map((label) => ({ label, value: label }))
  const phrase = query.trim().toLocaleLowerCase('tr')
  const matches = all.filter((item) =>
    [item.label, item.value].join(' ').toLocaleLowerCase('tr').includes(phrase),
  )
  const chosen = selections(value)
  function toggle(key: string) {
    const next = chosen.includes(key) ? chosen.filter((v) => v !== key) : [...chosen, key]
    onChange(next.length ? JSON.stringify(next) : '')
  }
  const current = !tags && value && all.find((o) => o.value === value)
  return (
    <div className="min-w-0 space-y-2">
      {tags && !!chosen.length && (
        <div className="flex flex-wrap gap-1">
          {chosen.map((key) => (
            <button
              key={key}
              type="button"
              className="flex min-h-8 max-w-full items-center gap-1 rounded-md border border-(--accent) bg-(--surface) px-2 text-xs"
              aria-label={key + ' etiketini kaldır'}
              onClick={() => toggle(key)}
            >
              <span className="truncate">{key}</span>
              <X size={14} aria-hidden />
            </button>
          ))}
        </div>
      )}
      <input
        type="search"
        id={tags ? id : undefined}
        className={inputClass(tags && invalid)}
        value={query}
        aria-label={field.label + ' içinde ara'}
        placeholder="Seçenek ara"
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (matches.length === 1 && phrase) {
              if (tags) toggle(matches[0].value)
              else onChange(matches[0].value)
              search('')
            }
          }
        }}
      />
      {tags ? (
        <div
          role="group"
          aria-label={field.label}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="flex max-h-40 flex-wrap gap-1 overflow-auto p-1"
        >
          {matches.map(({ value: key, label }) => (
            <button
              type="button"
              key={key}
              aria-pressed={chosen.includes(key)}
              onClick={() => toggle(key)}
              className="flex min-h-8 max-w-full items-center gap-1 rounded-md border border-(--border) px-2 text-xs hover:bg-(--surface) aria-pressed:border-(--accent)"
            >
              {chosen.includes(key) && <Check size={14} className="shrink-0" aria-hidden />}
              <span className="break-all">{label}</span>
            </button>
          ))}
        </div>
      ) : (
        <select
          id={id}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            search('')
          }}
          className={inputClass(invalid)}
          aria-required={field.required}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        >
          <option value="">Seçin</option>
          {current && !matches.includes(current) && (
            <option hidden value={value}>
              {current.label}
            </option>
          )}
          {matches.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {phrase && (
        <p role="status" className="text-xs text-(--fg-2)">
          {matches.length === 1 ? 'Tek sonuç var. Enter ile seçin.' : matches.length + ' sonuç'}
        </p>
      )}
    </div>
  )
}

export function FieldWidget(props: WidgetProps) {
  const { field, id, value, invalid, describedBy, onChange } = props
  const a11y = { 'aria-required': field.required, 'aria-invalid': invalid, 'aria-describedby': describedBy }
  if (field.widget === 'tags' || field.widget === 'search') return <FilteredChoices {...props} />
  if (field.widget === 'switch')
    return (
      <label className="inline-flex min-h-8 cursor-pointer items-center gap-2">
        <input
          id={id}
          {...a11y}
          className="peer sr-only"
          type="checkbox"
          role="switch"
          checked={value === 'yes'}
          onChange={(e) => onChange(e.target.checked ? 'yes' : '')}
        />
        <span className="flex h-5 w-9 items-center rounded-full border border-(--border) bg-(--surface) px-0.5 peer-checked:justify-end peer-checked:bg-(--accent) peer-focus-visible:ring-2 peer-focus-visible:ring-(--accent) peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-(--bg)">
          <span className="size-3.5 rounded-full bg-(--fg-1)" />
        </span>
        <span className="text-xs text-(--fg-2)" aria-hidden>
          {value === 'yes' ? 'Açık' : 'Kapalı'}
        </span>
      </label>
    )
  if (field.widget === 'buttons' || field.widget === 'rating') {
    const stars = field.widget === 'rating'
    const choices = stars ? ['1', '2', '3', '4', '5'] : (field.choices ?? [])
    return (
      <div role="radiogroup" aria-label={field.label} {...a11y} className="flex flex-wrap items-center gap-1">
        {choices.map((choice, index) => (
          <label key={choice} className="max-w-full cursor-pointer">
            <input
              type="radio"
              name={id}
              id={index === 0 ? id : undefined}
              className="peer sr-only"
              checked={value === choice}
              value={choice}
              aria-label={stars ? choice + ' yıldız' : choice}
              onChange={() => onChange(choice)}
            />
            <span className="flex min-h-8 min-w-8 items-center justify-center rounded-md border border-(--border) bg-(--surface) px-1.5 text-xs text-(--fg-2) hover:border-(--border-hover) peer-checked:border-(--accent) peer-checked:text-(--fg-1) peer-focus-visible:ring-2 peer-focus-visible:ring-(--accent)">
              {stars ? (
                <Star size={16} aria-hidden fill={Number(value) > index ? 'currentColor' : 'none'} />
              ) : (
                <span className="break-all">{choice}</span>
              )}
            </span>
          </label>
        ))}
        {stars && <span className="px-1 text-xs tabular-nums">{value || '–'} / 5</span>}
        {value && !field.required && (
          <Button variant="ghost" aria-label={field.label + ' seçimini temizle'} onClick={() => onChange('')}>
            <X size={14} />
          </Button>
        )}
      </div>
    )
  }
  const range = field.widget === 'range'
  const step = (delta: number) => {
    const next = new Decimal(value || 0).plus(delta)
    onChange(next.isNegative() ? '0' : next.toString())
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {range ? (
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={value || 0}
          onChange={(e) => onChange(e.target.value)}
          aria-label={field.label + ' yüzdesi'}
          className="h-8 min-w-0 flex-1 basis-24 accent-(--accent)"
        />
      ) : (
        <Button aria-label={field.label + ' azalt'} disabled={Number(value) <= 0} onClick={() => step(-1)}>
          <Minus size={14} />
        </Button>
      )}
      <input
        id={id}
        type="number"
        value={value}
        min={0}
        max={range ? 100 : undefined}
        step={range ? 1 : 'any'}
        placeholder={field.placeholder}
        className={
          inputClass(invalid) +
          ' ' +
          NUMBER_INPUT_CLASS +
          ' min-w-0 ' +
          (range ? 'max-w-16' : 'flex-1 basis-12')
        }
        {...a11y}
        onChange={(e) => onChange(e.target.value)}
      />
      {range ? (
        <span className="text-xs text-(--fg-2)">%</span>
      ) : (
        <Button aria-label={field.label + ' artır'} onClick={() => step(1)}>
          <Plus size={14} />
        </Button>
      )}
    </div>
  )
}
