import React from 'react'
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
    className="fixed inset-0 z-130 flex min-h-dvh items-center justify-center bg-white font-sans"
    style={{ backgroundColor: '#FFFFFF' }}
    role="status"
    aria-label="Loading"
  >
    <div className="flex flex-col items-center gap-4">
      <div className="size-12 animate-spin rounded-full border-4 border-gray-200 border-t-[#2196F3]" aria-hidden="true" />
      <p className="text-sm font-medium tracking-wide text-gray-700">Loading...</p>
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
