// Animate UI Accordion — used for the landing page FAQ and any disclosure list.
//
// Sizing comes from the shared scale in `lib/size.ts`.

import React from 'react'
import { Accordion as AccordionPrimitive } from '@animate-ui/react/primitives/radix-ui'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'
import { radius, text } from '../../lib/size'

const Accordion = AccordionPrimitive.Root

const AccordionItem = React.forwardRef<
  React.ComponentRef<typeof AccordionPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
>(({ className, ...props }, ref) => (
  <AccordionPrimitive.Item
    ref={ref}
    className={cn(
      'overflow-hidden border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)]',
      radius.xl,
      'transition-colors data-[state=open]:border-[var(--theme-p,#1E293B)]',
      className
    )}
    {...props}
  />
))
AccordionItem.displayName = 'AccordionItem'

const AccordionTrigger = React.forwardRef<
  React.ComponentRef<typeof AccordionPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Header className="flex">
    <AccordionPrimitive.Trigger
      ref={ref}
      className={cn(
        'group flex flex-1 items-center justify-between gap-4 px-6 py-5 text-left',
        'font-bold text-[var(--theme-text,#0F172A)] transition-colors',
        'hover:text-[var(--theme-p,#1E293B)] focus-visible:outline-none',
        'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--theme-p,#1E293B)] cursor-pointer',
        text.bodyLg,
        className
      )}
      {...props}
    >
      {children}
      <ChevronDown
        className="h-4 w-4 shrink-0 text-[var(--theme-p,#1E293B)] transition-transform duration-200 group-data-[state=open]:rotate-180"
        aria-hidden="true"
      />
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
))
AccordionTrigger.displayName = 'AccordionTrigger'

const AccordionContent = React.forwardRef<
  React.ComponentRef<typeof AccordionPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Content
    ref={ref}
    className={cn(
      'px-6 pb-6 font-medium leading-relaxed text-[var(--theme-text2,#334155)]',
      text.body,
      className
    )}
    {...props}
  >
    {children}
  </AccordionPrimitive.Content>
))
AccordionContent.displayName = 'AccordionContent'

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
