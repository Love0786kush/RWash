// Animate UI Select — themed replacement for native <select> in the booking flow.
//
// The trigger uses the same height table as the Button and the Input, so a
// form stacks into a clean column of equal-width controls.

import React from 'react'
import { Select as SelectPrimitive } from '@animate-ui/react/primitives/radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'
import { controlHeight, fieldPadding, radius, text } from '../../lib/size'

const Select = SelectPrimitive.Root
const SelectValue = SelectPrimitive.Value
const SelectGroup = SelectPrimitive.Group

const SelectTrigger = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={cn(
      'flex w-full items-center justify-between gap-2 border border-[var(--theme-border,#E2E8F0)]',
      'bg-[var(--theme-card,#fff)] text-[var(--theme-text,#0F172A)]',
      'transition-all outline-none',
      'focus:border-[var(--theme-p,#1E293B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)]',
      'disabled:cursor-not-allowed disabled:opacity-60',
      '[&>span]:truncate',
      controlHeight.md,
      fieldPadding.md,
      radius.md,
      text.bodyLg,
      className
    )}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="h-4 w-4 shrink-0 text-[var(--theme-text2,#334155)]" aria-hidden="true" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
))
SelectTrigger.displayName = 'SelectTrigger'

const SelectContent = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = 'popper', ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      position={position}
      className={cn(
        'z-[1100] max-h-72 min-w-[8rem] overflow-hidden border border-[var(--theme-border,#E2E8F0)]',
        'bg-[var(--theme-card,#fff)] text-[var(--theme-text,#0F172A)] elev-md',
        radius.md,
        className
      )}
      {...props}
    >
      <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
))
SelectContent.displayName = 'SelectContent'

const SelectItem = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex w-full cursor-pointer select-none items-center rounded-lg py-2.5 pl-3 pr-9 outline-none',
      'transition-colors focus:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)]',
      'data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
      text.bodyLg,
      className
    )}
    {...props}
  >
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <span className="absolute right-3 flex h-4 w-4 items-center justify-center">
      <SelectPrimitive.ItemIndicator>
        <Check className="h-3.5 w-3.5 text-[var(--theme-p,#1E293B)]" aria-hidden="true" />
      </SelectPrimitive.ItemIndicator>
    </span>
  </SelectPrimitive.Item>
))
SelectItem.displayName = 'SelectItem'

export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectItem }
