import { Button } from '../ui/Button'

export function FormTabs({
  names,
  current,
  choose,
}: {
  names: string[]
  current: string
  choose: (name: string) => void
}) {
  if (names.length < 2) return null
  return (
    <div
      role="group"
      aria-label="Form sekmeleri"
      className="flex flex-wrap gap-2 border-b border-(--border) pb-3"
    >
      {names.map((name) => (
        <Button
          key={name}
          size="sm"
          variant={name === current ? 'secondary' : 'ghost'}
          aria-pressed={name === current}
          className="max-w-full"
          onClick={() => choose(name)}
        >
          <span className="truncate">{name}</span>
        </Button>
      ))}
    </div>
  )
}
