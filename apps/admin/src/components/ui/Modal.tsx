import type { FC, ReactNode } from "react";
import {
  Modal as BoardModal,
  ModalBody,
  ModalHeader,
} from "@/components/base/modal/modal";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export const Modal: FC<ModalProps> = ({ isOpen, onClose, title, children }) => (
  <BoardModal
    isOpen={isOpen}
    onOpenChange={(open) => {
      if (!open) onClose();
    }}
    size="lg"
    aria-label={title}
  >
    {title ? <ModalHeader title={title} /> : null}
    <ModalBody>{children}</ModalBody>
  </BoardModal>
);
