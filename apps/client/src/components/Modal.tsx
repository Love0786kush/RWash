// Modal — thin wrapper over the shared Animate UI Dialog.
//
// The dialog primitive (focus trap, escape, scroll lock, enter/exit motion)
// lives in `components/ui/dialog.tsx`; this file only keeps the historic
// `isOpen / onClose / title / children / size` API so existing call sites
// don't change.

import React, { ReactNode } from 'react'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui/dialog'

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = 'xl',
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent size={size} className="p-0">
        <DialogHeader>
          <DialogTitle className="text-base font-extrabold tracking-tight text-[var(--theme-text,#0F172A)]">
            {title}
          </DialogTitle>
          {description && (
            <DialogDescription className="text-xs text-[var(--theme-text2,#334155)]">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogBody className="p-6 md:p-8">{children}</DialogBody>
      </DialogContent>
    </Dialog>
  )
}
