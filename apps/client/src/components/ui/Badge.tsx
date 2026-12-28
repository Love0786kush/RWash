// Badge + Skeleton — small status labels and loading placeholders.
//
// Type and padding come from the shared scale in `lib/size.ts`.

import React from 'react'
import { cn } from '../../lib/cn'
import { radius, text } from '../../lib/size'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

const TONES: Record<Tone, string> = {
  neutral:
    'text-[var(--theme-text2,#334155)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] border-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)]',
  accent:
    'text-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_12%,transparent)] border-[color-mix(in_srgb,var(--theme-p,#1E293B)_24%,transparent)]',
  success: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  warning: 'text-amber-700 bg-amber-50 border-amber-200',
  danger: 'text-rose-700 bg-rose-50 border-rose-200',
}

export const Badge: React.FC<React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }> = ({
  className,
  tone = 'neutral',
  ...props
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 border px-2.5 py-1 font-extrabold uppercase tracking-wider',
      radius.pill,
      text.tiny,
      TONES[tone],
      className
    )}
    {...props}
  />
)

export const Skeleton: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn('animate-pulse bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_12%,transparent)]', radius.md, className)}
    {...props}
  />
)

export default Badge
