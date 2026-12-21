interface LogoMarkProps {
  size?: number
  /** Rounded accent tile variant (app icon); default is the bare mark. */
  tile?: boolean
}

/**
 * Shared mark geometry — three nodes on a single S-curve
 * (DESIGN.md §1, docs/design/assets/istraflow-*.svg).
 */
function MarkShapes({
  stroke,
  fill,
  strokeWidth,
  radius,
  transform,
}: {
  stroke: string
  fill: string
  strokeWidth: number
  radius: number
  transform?: string
}) {
  return (
    <g
      transform={transform}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M5 15.5 C8.5 9.8 10.2 9.6 12 11.6 C13.8 13.6 15.5 13.4 19 8.8"
        fill="none"
      />
      <circle cx="5" cy="15.5" r={radius} fill={fill} stroke="none" />
      <circle cx="12" cy="11.6" r={radius} fill={fill} stroke="none" />
      <circle cx="19" cy="8.8" r={radius} fill={fill} stroke="none" />
    </g>
  )
}

/**
 * IstraFlow mark — three nodes on a single S-curve (DESIGN.md §1).
 * Geometry is taken verbatim from docs/design/assets/istraflow-*.svg.
 */
export function LogoMark({ size = 24, tile = false }: LogoMarkProps) {
  if (tile) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect width="24" height="24" rx="5.5" fill="var(--accent)" />
        <MarkShapes
          stroke="var(--bg)"
          fill="var(--bg)"
          strokeWidth={2.4}
          radius={2.7}
          transform="translate(4.35 4.35) scale(0.6375)"
        />
      </svg>
    )
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <MarkShapes
        stroke="var(--accent)"
        fill="var(--accent)"
        strokeWidth={2.4}
        radius={2.9}
      />
    </svg>
  )
}

/** Sidebar lockup: mark + `Istra`/`Flow` wordmark (wordmark in Geist 600). */
export function LogoLockup() {
  return (
    <div className="flex items-center gap-2.5" role="img" aria-label="IstraFlow">
      <LogoMark size={24} />
      <span className="text-[15px] font-semibold tracking-[-0.01em] whitespace-nowrap max-[1279px]:hidden">
        <span className="text-(--fg-1)">Istra</span>
        <span className="text-(--accent)">Flow</span>
      </span>
    </div>
  )
}
