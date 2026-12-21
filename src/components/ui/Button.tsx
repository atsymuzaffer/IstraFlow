import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  children: ReactNode
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-(--accent) text-(--bg) hover:bg-[color-mix(in_srgb,var(--accent)_85%,white)]',
  secondary:
    'border border-(--border) bg-(--surface) text-(--fg-1) hover:border-(--fg-4)',
  ghost: 'text-(--fg-2) hover:bg-(--surface) hover:text-(--fg-1)',
  danger:
    'border border-[rgba(244,63,94,0.25)] bg-[rgba(244,63,94,0.1)] text-(--rejected)',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-xs',
  md: 'h-8 px-3 text-[13px]',
  lg: 'h-9 px-3.5 text-[13px]',
}

/** Button variants per DESIGN.md §11 / preview.html `.btn`. */
export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
