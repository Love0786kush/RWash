import React from 'react'
import { RiCarLine } from '@remixicon/react'
import { Spinner as BoardSpinner, type SpinnerSize } from '@/components/base/spinner/spinner'
import { Skeleton } from '@/components/base/skeleton/skeleton'
import { cx } from '@/utils/cx'

interface SpinnerProps {
  size?: 'small' | 'medium' | 'large';
  color?: 'primary' | 'white';
}

const SIZE_MAP: Record<NonNullable<SpinnerProps['size']>, SpinnerSize> = {
  small: 'sm',
  medium: 'lg',
  large: 'xl',
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 'medium', color = 'primary' }) => (
  <span className="inline-flex shrink-0 items-center justify-center">
    <BoardSpinner
      size={SIZE_MAP[size]}
      aria-label="loading"
      className={cx(color === 'white' ? 'text-text-white' : 'text-accent-500')}
    />
  </span>
)

export const FullPageSpinner: React.FC = () => (
  <div
    className="fixed inset-0 z-130 flex items-center justify-center overflow-hidden bg-background-full p-5 font-sans"
    role="status"
    aria-label="Loading RWash admin"
  >
    <div aria-hidden className="absolute start-1/4 top-1/4 size-72 animate-pulse rounded-full bg-accent-300/20 blur-3xl" />
    <div aria-hidden className="absolute end-1/4 bottom-1/4 size-64 rounded-full bg-accent-400/10 blur-3xl" />

    <div className="relative w-full max-w-sm rounded-3xl border border-border-button-default bg-background-primary-default p-8 text-center shadow-dropdown">
      <div className="relative mx-auto size-24">
        <div aria-hidden className="absolute inset-0 animate-pulse rounded-full bg-accent-400/30 blur-xl" />
        <div aria-hidden className="absolute -inset-2 flex items-center justify-center">
          <BoardSpinner size="xl" className="scale-[2.1] text-accent-500" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center rounded-2lg bg-button-primary text-text-white shadow-xs">
          <RiCarLine className="size-10" aria-hidden />
        </div>
      </div>

      <h1 className="mt-6 font-display text-title-1-medium uppercase text-text-primary">RWash</h1>
      <p className="mt-1 text-caption-1-semibold uppercase tracking-[0.28em] text-text-tertiary">
        Detailing Redefined
      </p>

      <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-background-tertiary-default">
        <div className="animate-loading-bar h-full w-1/3 rounded-full bg-accent-500" />
      </div>
      <p className="mt-4 text-body-2-medium uppercase tracking-wide text-text-tertiary">
        Loading admin panel…
      </p>
    </div>
  </div>
)

// Theme-adaptive skeleton loader built from BoardUI Skeleton blocks.
export const SkeletonLoader: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="flex w-full flex-col gap-4" aria-busy>
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="flex w-full items-center gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-3"
      >
        <Skeleton shape="rect" className="size-10 shrink-0" />
        <div className="flex flex-1 flex-col gap-2 py-1">
          <Skeleton shape="text" className="h-3.5 w-2/5" />
          <Skeleton shape="text" className="h-2.5 w-3/4" />
        </div>
        <Skeleton shape="rect" className="h-8 w-20 shrink-0" />
      </div>
    ))}
  </div>
)
