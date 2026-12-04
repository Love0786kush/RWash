import React from 'react'
import { Car } from 'lucide-react'

interface SpinnerProps {
  size?: 'small' | 'medium' | 'large';
  color?: 'primary' | 'white';
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 'medium', color = 'primary' }) => {
  const sizeClasses = {
    small: 'h-4 w-4 border-2',
    medium: 'h-8 w-8 border-3',
    large: 'h-14 w-14 border-4',
  }

  return (
    <div className="flex items-center justify-center">
      <div
        className={`animate-spin rounded-full border-solid border-t-transparent ${sizeClasses[size]}`}
        style={{
          borderColor: color === 'white' ? '#FFFFFF' : 'var(--theme-p, currentColor)',
          borderTopColor: 'transparent',
        }}
        role="status"
        aria-label="loading"
      />
    </div>
  )
}

export const FullPageSpinner: React.FC = () => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5 overflow-hidden font-sans transition-colors duration-300"
      style={{ backgroundColor: 'var(--theme-bg, #FFF8F0)', color: 'var(--theme-text, #3D1E0B)' }}
      role="status"
      aria-label="Loading RWash"
    >
      <div
        className="absolute top-1/4 left-1/4 h-72 w-72 rounded-full blur-3xl opacity-20 animate-pulse"
        style={{ backgroundColor: 'var(--theme-p, #8C471E)' }}
      />
      <div
        className="absolute bottom-1/4 right-1/4 h-64 w-64 rounded-full blur-3xl opacity-10"
        style={{ backgroundColor: 'var(--theme-accent, #A65D2E)' }}
      />

      <div
        className="relative w-full max-w-sm rounded-3xl border p-8 text-center shadow-2xl animate-fade-in"
        style={{
          backgroundColor: 'var(--theme-card, #FFFFFF)',
          borderColor: 'var(--theme-border, #E6CBB2)',
        }}
      >
        <div className="relative mx-auto h-24 w-24">
          <div
            className="absolute inset-0 rounded-full blur-xl opacity-30 animate-pulse"
            style={{ backgroundColor: 'var(--theme-p, #8C471E)' }}
          />
          <div
            className="absolute inset-1 rounded-full border-4 border-t-transparent animate-spin"
            style={{ borderColor: 'var(--theme-p, #8C471E)', borderTopColor: 'transparent' }}
          />
          <div
            className="absolute inset-0 flex items-center justify-center rounded-2xl shadow-lg"
            style={{ backgroundColor: 'var(--theme-btn, #8C471E)', color: 'var(--theme-btn-text, #FFFFFF)' }}
          >
            <Car className="h-10 w-10" strokeWidth={2.2} />
          </div>
        </div>

        <h1 className="mt-6 font-display text-2xl font-black uppercase tracking-tight">RWash</h1>
        <p
          className="mt-1 text-[9px] font-black uppercase tracking-[0.28em]"
          style={{ color: 'var(--theme-text2, #542E16)' }}
        >
          Detailing Redefined
        </p>

        <div
          className="mt-6 h-1.5 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #8C471E) 14%, transparent)' }}
        >
          <div
            className="h-full w-1/3 rounded-full animate-loading-bar"
            style={{ backgroundColor: 'var(--theme-p, #8C471E)' }}
          />
        </div>
        <p
          className="mt-4 text-xs font-bold uppercase tracking-wider"
          style={{ color: 'var(--theme-text2, #542E16)' }}
        >
          Loading your experience…
        </p>
      </div>
    </div>
  )
}

// 100% Dynamic Theme-Adaptive Skeleton Loader (Zero Brown Shade)
export const SkeletonLoader: React.FC<{ rows?: number }> = ({ rows = 4 }) => {
  return (
    <div className="space-y-4 w-full animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-4 w-full p-3 rounded-2xl border"
          style={{
            backgroundColor: 'var(--theme-card, #FFFFFF)',
            borderColor: 'var(--theme-border, rgba(148, 163, 184, 0.2))',
          }}
        >
          <div
            className="h-10 w-10 rounded-xl flex-shrink-0"
            style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #64748B) 14%, transparent)' }}
          />
          <div className="flex-1 space-y-2 py-1">
            <div
              className="h-3.5 rounded-full w-2/5"
              style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #64748B) 16%, transparent)' }}
            />
            <div
              className="h-2.5 rounded-full w-3/4"
              style={{ backgroundColor: 'color-mix(in srgb, var(--theme-text, #64748B) 10%, transparent)' }}
            />
          </div>
          <div
            className="h-8 w-20 rounded-xl flex-shrink-0"
            style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #64748B) 12%, transparent)' }}
          />
        </div>
      ))}
    </div>
  )
}
