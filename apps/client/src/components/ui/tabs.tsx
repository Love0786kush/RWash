// Animate UI Tabs — one sliding indicator, panels that cross-fade.
//
// Sizing comes from the shared scale in `lib/size.ts`.

import React from 'react'
import { Tabs as TabsPrimitive } from '@animate-ui/react/primitives/radix-ui'
import { cn } from '../../lib/cn'
import { controlHeight, radius, text } from '../../lib/size'

const Tabs = TabsPrimitive.Root

const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      'relative isolate inline-flex items-center gap-1 border border-[var(--theme-border,#E2E8F0)] p-1',
      'bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)]',
      radius.xl,
      className
    )}
    {...props}
  />
))
TabsList.displayName = 'TabsList'

const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'relative z-10 cursor-pointer whitespace-nowrap px-4 font-bold uppercase tracking-wider',
      'text-[var(--theme-text2,#334155)] transition-colors duration-200',
      'hover:text-[var(--theme-text,#0F172A)]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]',
      // Animate UI copies the active tab's surface onto its sliding
      // indicator, so the active tab must own the colour.
      'data-[state=active]:bg-[var(--theme-btn,#1E293B)] data-[state=active]:text-[var(--theme-btn-text,#fff)]',
      controlHeight.sm,
      radius.md,
      text.label,
      className
    )}
    {...props}
  />
))
TabsTrigger.displayName = 'TabsTrigger'

const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn('focus-visible:outline-none', className)}
    {...props}
  />
))
TabsContent.displayName = 'TabsContent'

export { Tabs, TabsList, TabsTrigger, TabsContent }
