// Blinkit-style ADD pill: "ADD" becomes − count + once the service is in the
// cart. The ADD state carries an Animate UI tooltip; the stepper is text-only.

import React from 'react'
import { Minus, Plus } from 'lucide-react'
import { useCart, type CartServiceInput } from '../context/CartContext'
import { Button } from './ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip'

interface Props {
  service: CartServiceInput
  size?: 'sm' | 'md'
}

export const AddToCartButton: React.FC<Props> = ({ service, size = 'sm' }) => {
  const { qtyOf, addItem, setQty } = useCart()
  const qty = qtyOf(service.id)

  const pillHeight = size === 'md' ? 'h-11' : 'h-9'
  const textClass = size === 'md' ? 'text-xs' : 'text-[11px]'

  if (qty <= 0) {
    return (
      <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation()
                addItem(service)
              }}
              className={`${pillHeight} shrink-0 rounded-lg border-2 border-[var(--theme-p,#1E293B)] px-4 font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] ${textClass}`}
              aria-label={`Add ${service.name} to cart`}
            >
              ADD
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>Add to cart</TooltipContent>
      </Tooltip>
      </TooltipProvider>
    )
  }

  return (
    <div
      className={`inline-flex shrink-0 items-center overflow-hidden rounded-lg border-2 border-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] ${pillHeight}`}
      role="group"
      aria-label={`${service.name} quantity in cart`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setQty(service.id, qty - 1)
        }}
        className="flex h-full items-center px-2.5 font-black text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--theme-p,#1E293B)]"
        aria-label={`Decrease quantity of ${service.name}`}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span className={`min-w-6 text-center font-black tabular-nums text-[var(--theme-p,#1E293B)] ${textClass}`} aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setQty(service.id, qty + 1)
        }}
        className="flex h-full items-center px-2.5 font-black text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--theme-p,#1E293B)]"
        aria-label={`Increase quantity of ${service.name}`}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
