// Card — the surface every panel, tile and article sits on.
//
// Padding comes from the shared scale in `lib/size.ts`; a card can be dense
// (`sm`) or generous (`lg`) but never a one-off.

import React from 'react'
import { cn } from '../../lib/cn'
import { cardPadding, radius, text } from '../../lib/size'

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: 'sm' | 'md' | 'lg'
  /** Removes the hover lift — use on surfaces that are not clickable. */
  flat?: boolean
}

export const Card: React.FC<CardProps> = ({ className, size = 'md', flat = false, ...props }) => (
  <div
    className={cn(
      'border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] text-[var(--theme-text,#0F172A)]',
      radius.xl,
      cardPadding[size],
      'transition-shadow duration-300',
      flat ? 'elev-sm' : 'elev-sm hover:elev-md',
      className
    )}
    {...props}
  />
)

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('space-y-1.5', className)} {...props} />
)

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({ className, ...props }) => (
  <h3 className={cn('font-extrabold tracking-tight', text.lead, className)} {...props} />
)

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({ className, ...props }) => (
  <p className={cn('font-medium leading-relaxed text-[var(--theme-text2,#334155)]', text.body, className)} {...props} />
)

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn(className)} {...props} />
)

export const CardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('flex items-center gap-3', className)} {...props} />
)

export default Card
