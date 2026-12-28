import React from 'react'
import {
  Modal as BoardModal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from '@/components/base/modal/modal'
import type { ModalSize } from '@/components/base/modal/modal'

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  size = 'md',
  footer,
}) => {
  // Esc se popup band hona chahiye (BoardModal ke apne close ke saath-saath).
  React.useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  return (
    <BoardModal
      isOpen={isOpen}
      onOpenChange={(open) => { if (!open) onClose() }}
      size={size as ModalSize}
      aria-label={title}
    >
      <ModalHeader title={title} />
      <ModalBody>{children}</ModalBody>
      {footer ? <ModalFooter>{footer}</ModalFooter> : null}
    </BoardModal>
  )
}
