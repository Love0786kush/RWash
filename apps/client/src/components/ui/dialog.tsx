// Animate UI Dialog — the single modal implementation for the client app.
//
// Replaces the hand-rolled `Modal` and `ConfirmDialog` components: focus trap,
// escape handling, scroll lock and the enter/exit motion all come from Radix
// via Animate UI, so every dialog in the app behaves identically.
//
// Sizing comes from the shared scale in `lib/size.ts`.

import React from 'react'
import { Dialog as DialogPrimitive } from '@animate-ui/react/primitives/radix-ui'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { radius } from '../../lib/size'
import { Button } from './button'

const Dialog = DialogPrimitive.Root
const DialogPortal = DialogPrimitive.Portal
const DialogOverlay = DialogPrimitive.Overlay
const DialogTitle = DialogPrimitive.Title
const DialogDescription = DialogPrimitive.Description
const DialogClose = DialogPrimitive.Close

const SIZES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
} as const

const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    showClose?: boolean
    size?: keyof typeof SIZES
  }
>(({ className, children, showClose = true, size = 'lg', ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay className="fixed inset-0 z-[999] bg-slate-950/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed left-1/2 top-1/2 z-[1000] flex max-h-[92vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden',
        'border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)]',
        'text-[var(--theme-text,#0F172A)] elev-dialog outline-none',
        'focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]',
        radius.xl,
        SIZES[size],
        className
      )}
      {...props}
    >
      {children}
      {showClose && (
        <DialogClose
          className="absolute right-4 top-4 rounded-xl p-1.5 text-[var(--theme-text2,#334155)] transition-colors hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] cursor-pointer"
          aria-label="Close dialog"
        >
          <X className="h-4.5 w-4.5" />
        </DialogClose>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
))
DialogContent.displayName = 'DialogContent'

const DialogHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'shrink-0 space-y-1 border-b border-[var(--theme-border,#E2E8F0)] px-6 py-5 pr-14',
      className
    )}
    {...props}
  />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div
    className={cn(
      'shrink-0 flex items-center justify-end gap-3 border-t border-[var(--theme-border,#E2E8F0)] px-6 py-4',
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = 'DialogFooter'

const DialogBody: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('flex-1 overflow-y-auto px-6 py-5', className)} {...props} />
)
DialogBody.displayName = 'DialogBody'

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
  Button,
}
