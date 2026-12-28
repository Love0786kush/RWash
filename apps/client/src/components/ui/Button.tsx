// Button ? the one button in the app.
// Built on Animate UI's button primitive for press feedback, with RWash
// theme tokens + the shared size scale for visuals.

import React, { forwardRef } from 'react'
import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button'
import { cn } from '../../lib/cn'
import {
  controlGap,
  controlHeight,
  controlPadding,
  controlText,
  radius,
  type Size,
} from '../../lib/size'

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  /** While true the button shows ONLY a loading circle ? never an icon. */
  isLoading?: boolean
  /** Render the styles on the child element (e.g. a react-router `Link`). */
  asChild?: boolean
}

const VARIANTS: Record<Variant, string> = {
  primary:
    'text-[var(--theme-btn-text,#fff)] bg-[var(--theme-btn,#1E293B)] hover:bg-[var(--theme-btn-hover,#334155)] shadow-[0_10px_24px_-12px_color-mix(in_srgb,var(--theme-btn,#1E293B)_75%,transparent)] hover:shadow-[0_14px_28px_-12px_color-mix(in_srgb,var(--theme-btn,#1E293B)_85%,transparent)]',
  secondary:
    'text-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_16%,transparent)] border border-[color-mix(in_srgb,var(--theme-p,#1E293B)_22%,transparent)]',
  outline:
    'text-[var(--theme-text,#0F172A)] border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] hover:border-[var(--theme-p,#1E293B)]',
  ghost:
    'text-[var(--theme-text2,#334155)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_9%,transparent)]',
  danger:
    'text-white bg-rose-600 hover:bg-rose-700 shadow-sm',
}

/** The one loading indicator used in every button. */
export function LoadingCircle({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent',
        className
      )}
      aria-hidden="true"
    />
  )
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      asChild = false,
      disabled,
      children,
      type = 'button',
      onDrag,
      onDragStart,
      onDragEnd,
      onAnimationStart,
      onAnimationEnd,
      onAnimationIteration,
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading
    const classes = cn(
      'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-extrabold uppercase tracking-wider transition-[background-color,border-color,color,box-shadow,opacity] duration-200 select-none',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--theme-bg,#F8FAFC)]',
      'disabled:opacity-50 disabled:cursor-not-allowed',
      controlHeight[size],
      controlPadding[size],
      controlGap[size],
      controlText[size],
      radius[size === 'lg' ? 'md' : 'sm'],
      VARIANTS[variant],
      className
    )
    const content = isLoading ? <LoadingCircle /> : children
    const motionProps = {
      tapScale: isDisabled ? 1 : 0.97,
      hoverScale: isDisabled ? 1 : 1.01,
      transition: { type: 'spring', stiffness: 500, damping: 28, mass: 0.5 } as const,
      className: classes,
    }

    if (asChild) {
      return (
        <AnimateButton
          ref={ref}
          asChild
          aria-busy={isLoading || undefined}
          aria-disabled={isDisabled || undefined}
          {...motionProps}
          {...props}
        >
          {content as React.ReactElement}
        </AnimateButton>
      )
    }

    return (
      <AnimateButton
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading || undefined}
        {...motionProps}
        {...props}
      >
        {content}
      </AnimateButton>
    )
  }
)
Button.displayName = 'Button'

export default Button
