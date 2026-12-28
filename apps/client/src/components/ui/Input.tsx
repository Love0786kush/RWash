// Text fields — input, textarea and label.
//
// Field heights come from the shared scale in `lib/size.ts`, which is the
// same table the Button reads from: a `sm` field is exactly as tall as a `sm`
// button, so a form stacks into a clean column of equal-width controls.

import React, { forwardRef } from 'react'
import { cn } from '../../lib/cn'
import {
  controlHeight,
  fieldPadding,
  radius,
  text,
  type Size,
} from '../../lib/size'

export interface FieldProps {
  size?: Size
}

export const inputBase =
  'w-full rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] ' +
  'text-[var(--theme-text,#0F172A)] ' +
  'placeholder:text-[color-mix(in_srgb,var(--theme-text2,#334155)_45%,transparent)] ' +
  'transition-all duration-200 outline-none ' +
  'focus:border-[var(--theme-p,#1E293B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)] ' +
  'disabled:opacity-60 disabled:cursor-not-allowed'

export const Input = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> & FieldProps
>(({ className, size = 'md', ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      inputBase,
      controlHeight[size],
      fieldPadding[size],
      text.bodyLg,
      radius.md,
      className
    )}
    {...props}
  />
))
Input.displayName = 'Input'

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps
>(({ className, size = 'md', ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      inputBase,
      fieldPadding[size],
      text.bodyLg,
      radius.md,
      'min-h-[96px] resize-y',
      className
    )}
    {...props}
  />
))
Textarea.displayName = 'Textarea'

export const Label: React.FC<React.LabelHTMLAttributes<HTMLLabelElement>> = ({ className, ...props }) => (
  <label
    className={cn(
      'mb-1.5 block font-bold uppercase tracking-wider text-[var(--theme-text2,#334155)]',
      text.label,
      className
    )}
    {...props}
  />
)

export default Input
