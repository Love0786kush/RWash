// Animate UI Tooltip — used for icon-only actions in the dashboard chrome.
//
// Sizing comes from the shared scale in `lib/size.ts`.

import React from 'react'
import { Tooltip as TooltipPrimitive } from '@animate-ui/react/primitives/radix-ui'
import { cn } from '../../lib/cn'
import { radius, text } from '../../lib/size'

const TooltipProvider = TooltipPrimitive.Provider
const Tooltip = TooltipPrimitive.Root
const TooltipTrigger = TooltipPrimitive.Trigger

const TooltipContent = React.forwardRef<
  React.ComponentRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        'z-[1100] px-2.5 py-1.5 font-semibold',
        'bg-[var(--theme-btn,#1E293B)] text-[var(--theme-btn-text,#fff)] elev-md',
        radius.md,
        'origin-(--radix-tooltip-content-transform-origin)',
        text.label,
        className
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
))
TooltipContent.displayName = 'TooltipContent'

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
