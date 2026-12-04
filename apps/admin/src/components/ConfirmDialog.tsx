import React from 'react'
import { AlertDialog } from '@/components/base/modal/modal'

interface ConfirmDialogProps {
  isOpen: boolean;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmText = 'Delete',
  cancelText = 'Cancel',
  onConfirm,
  onCancel,
  isLoading = false,
}) => (
  <AlertDialog
    isOpen={isOpen}
    onOpenChange={(open) => { if (!open) onCancel() }}
    title={title}
    description={message}
    confirmLabel={isLoading ? 'Processing…' : confirmText}
    cancelLabel={cancelText}
    onConfirm={onConfirm}
    onCancel={onCancel}
    isConfirmDisabled={isLoading}
    pendingLabel="Processing…"
  />
)
