// Animate UI Drawer — themed wrapper.
//
// Used for the mobile navigation and the booking coupon sheet. The drawer
// handles the drag-to-dismiss, spring open/close and the backdrop; we only
// supply the surface.
//
// The primitive adds no positioning of its own — callers pass the placement
// (`inset-y-0 left-0 w-72` for a side drawer, `inset-x-0 top-0` for a sheet).

import React from 'react'
import { Drawer as DrawerPrimitive } from '@animate-ui/react/primitives/radix-ui'
import { cn } from '../../lib/cn'

const Drawer = DrawerPrimitive.Root
const DrawerTrigger = DrawerPrimitive.Trigger
const DrawerPortal = DrawerPrimitive.Portal
const DrawerClose = DrawerPrimitive.Close
const DrawerTitle = DrawerPrimitive.Title
const DrawerDescription = DrawerPrimitive.Description

const DrawerOverlay = React.forwardRef<
  React.ComponentRef<typeof DrawerPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DrawerPrimitive.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-[1200] bg-slate-950/60 backdrop-blur-sm', className)}
    {...props}
  />
))
DrawerOverlay.displayName = 'DrawerOverlay'

const DrawerContent = React.forwardRef<
  React.ComponentRef<typeof DrawerPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DrawerPrimitive.Content>
>(({ className, ...props }, ref) => (
  <DrawerPrimitive.Content
    ref={ref}
    className={cn(
      'fixed z-[1201] flex flex-col border border-[var(--theme-border,#E2E8F0)]',
      'bg-[var(--theme-card,#fff)] text-[var(--theme-text,#0F172A)] elev-dialog outline-none',
      className
    )}
    {...props}
  />
))
DrawerContent.displayName = 'DrawerContent'

const DrawerHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('shrink-0 space-y-1 border-b border-[var(--theme-border,#E2E8F0)] px-6 py-5', className)} {...props} />
)
DrawerHeader.displayName = 'DrawerHeader'

const DrawerFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('shrink-0 flex items-center gap-3 border-t border-[var(--theme-border,#E2E8F0)] px-6 py-4', className)} {...props} />
)
DrawerFooter.displayName = 'DrawerFooter'

const DrawerBody: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('flex-1 overflow-y-auto px-6 py-5', className)} {...props} />
)
DrawerBody.displayName = 'DrawerBody'

export {
  Drawer,
  DrawerTrigger,
  DrawerPortal,
  DrawerOverlay,
  DrawerContent,
  DrawerClose,
  DrawerTitle,
  DrawerDescription,
  DrawerHeader,
  DrawerBody,
  DrawerFooter,
}
