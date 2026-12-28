// ConfirmDialog — thin wrapper over the shared Animate UI Dialog.
//
// The confirm button shows ONLY a loading circle while `isLoading` is true
// (never an icon, never a text change) — the app-wide button rule.

import React from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from './ui/dialog'

interface ConfirmDialogProps {
  isOpen: boolean;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onClose?: () => void;
  onCancel?: () => void;
  isLoading?: boolean;
  isDanger?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  onConfirm,
  onClose,
  onCancel,
  isLoading = false,
  isDanger = false
}) => {
  const handleClose = onCancel || onClose || (() => {})

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isLoading) handleClose() }}>
      <DialogContent size="sm" showClose={false} className="p-0">
        <DialogHeader className="border-b-0 pb-0">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
                isDanger
                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                  : 'border-amber-200 bg-amber-50 text-amber-600'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <DialogTitle className="text-lg font-bold text-[var(--theme-text,#0F172A)]">
              {title}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs leading-relaxed text-[var(--theme-text2,#334155)]">
            {message}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={handleClose} disabled={isLoading}>
            {cancelText}
          </Button>
          <Button
            variant={isDanger ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
