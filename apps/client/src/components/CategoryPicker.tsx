// Category covers as a filter.
//
// A category is more than a tab label: it owns a photo. This strip turns the
// filter into a row of image tiles so the catalogue reads as "pick a vibe,
// then a package". `All` has no photo, so it gets the themed solid tile.

import React from 'react'
import { motion } from 'motion/react'
import { LayoutGrid, Tag, CheckCircle2 } from 'lucide-react'
import { cn } from '../lib/cn'

export interface CategoryOption {
  name: string
  image_url: string | null
}

interface CategoryPickerProps {
  categories: CategoryOption[]
  value: string
  onChange: (value: string) => void
  className?: string
}

export const CategoryPicker: React.FC<CategoryPickerProps> = ({
  categories,
  value,
  onChange,
  className,
}) => (
  <div
    role="group"
    aria-label="Filter by category"
    className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5', className)}
  >
    {categories.map((cat) => {
      const active = cat.name === value
      return (
        <motion.button
          key={cat.name}
          type="button"
          onClick={() => onChange(cat.name)}
          aria-pressed={active}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className={cn(
            'group relative aspect-[4/3] overflow-hidden text-left outline-none transition-[border-color,box-shadow] duration-300 elev-sm hover:elev-md focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--theme-bg,#F8FAFC)]',
            'border-2',
            active
              ? 'border-[var(--theme-p,#1E293B)] elev-md'
              : 'border-[var(--theme-border,#E2E8F0)]',
          )}
          style={{ borderRadius: 'var(--card-radius, 22px)' }}
        >
          {cat.image_url ? (
            <img
              src={cat.image_url}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
          ) : (
            <span
              className="absolute inset-0 flex items-center justify-center bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_82%,#000)] text-white"
              aria-hidden="true"
            >
              {cat.name === 'All' ? (
                <LayoutGrid className="h-6 w-6 stroke-[1.5]" />
              ) : (
                <Tag className="h-6 w-6 stroke-[1.5]" />
              )}
            </span>
          )}

          <span
            className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
            aria-hidden="true"
          />

          <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
            <span className="on-image truncate text-[11px] font-extrabold uppercase leading-tight tracking-wide">
              {cat.name}
            </span>
            {active && (
              <CheckCircle2 className="mb-0.5 h-4 w-4 shrink-0 text-white" aria-hidden="true" />
            )}
          </span>
        </motion.button>
      )
    })}
  </div>
)
