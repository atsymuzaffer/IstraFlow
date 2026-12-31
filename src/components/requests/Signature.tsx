import { useRef, useState, type PointerEvent } from 'react'
import { strokes, maxPoints, type Point, type Ink } from '../../domain/capture'
import { Button } from '../ui/Button'

function Trace({ ink }: { ink: Ink }) {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {ink.map((line, i) => (
        <polyline key={i} points={line.map((point) => point.join(',')).join(' ')} />
      ))}
    </g>
  )
}
export function Signed({ value }: { value: string }) {
  return (
    <svg viewBox="0 0 400 144" role="img" aria-label="Kaydedilen imza" className="w-full max-w-sm">
      <Trace ink={strokes(value)} />
    </svg>
  )
}
export function Signature({
  value,
  id,
  label,
  onChange,
}: {
  value: string
  id: string
  label: string
  onChange: (v: string) => void
}) {
  const saved = strokes(value)
  const [current, set] = useState<Point[]>([])
  const [message, notify] = useState('')
  const pen = useRef<number | null>(null)
  function point(e: PointerEvent<SVGSVGElement>): Point {
    const b = e.currentTarget.getBoundingClientRect()
    return [
      Math.round(400 * Math.max(0, Math.min(1, (e.clientX - b.left) / b.width))),
      Math.round(144 * Math.max(0, Math.min(1, (e.clientY - b.top) / b.height))),
    ]
  }
  function save(ink: Ink) {
    onChange(ink.length ? JSON.stringify(ink) : '')
    notify('')
  }
  function end(e: PointerEvent<SVGSVGElement>) {
    if (pen.current !== e.pointerId) return
    pen.current = null
    if (current.length >= 2) save([...saved, current])
    set([])
  }
  const room = maxPoints - saved.reduce((n, s) => n + s.length, 0)
  return (
    <div className="space-y-2 text-xs">
      <svg
        id={id}
        viewBox="0 0 400 144"
        className="block w-full max-w-lg touch-none rounded-lg border border-(--border) bg-(--surface)"
        role="img"
        aria-label={label + ' imza alanı'}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || e.currentTarget.closest('fieldset:disabled')) return
          if (room < 2 || saved.length >= 48) {
            notify('İmza alanı doldu. Son çizgiyi geri alabilir veya temizleyebilirsiniz.')
            return
          }
          e.currentTarget.setPointerCapture(e.pointerId)
          pen.current = e.pointerId
          set([point(e)])
        }}
        onPointerMove={(e) => {
          if (pen.current !== e.pointerId) return
          const next = point(e)
          set((line) => {
            const last = line.at(-1)
            if (!last || Math.hypot(last[0] - next[0], last[1] - next[1]) < 1.5) return line
            return [...(line.length >= room ? line.filter((_, i) => i % 2 === 0) : line), next]
          })
        }}
        onPointerUp={end}
        onPointerCancel={() => {
          set([])
          pen.current = null
        }}
        onLostPointerCapture={end}
      >
        <path d="M20 116H380" stroke="var(--border-hover)" strokeDasharray="4 4" />
        <Trace ink={[...saved, current]} />
      </svg>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!saved.length} onClick={() => save(saved.slice(0, -1))}>
          Son çizgiyi geri al
        </Button>
        <Button variant="ghost" size="sm" disabled={!saved.length} onClick={() => save([])}>
          İmzayı temizle
        </Button>
      </div>
      <p className="text-(--fg-2)" role="status">
        {message || 'Fare, kalem veya parmağınızla çizin. Bu imza görsel olarak saklanır.'}
      </p>
    </div>
  )
}
