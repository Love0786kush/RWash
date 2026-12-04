import React from 'react'
import { Notification } from '@/components/base/notification/notification'
import type { NotificationStatus } from '@/components/base/notification/notification'

interface AlertProps {
  type: 'success' | 'error' | 'warning';
  message: string;
  onClose?: () => void;
}

const STATUS: Record<AlertProps['type'], NotificationStatus> = {
  success: 'success',
  error: 'error',
  warning: 'error',
}

export const Alert: React.FC<AlertProps> = ({ type, message, onClose }) => (
  <Notification
    title={message}
    status={STATUS[type]}
    dismissible={Boolean(onClose)}
    onDismiss={onClose}
    className="max-w-full"
  />
)
