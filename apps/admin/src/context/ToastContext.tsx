import React, { createContext, useContext, useCallback, ReactNode } from 'react'
import { toast } from '@/components/base/toast/toast'

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  duration?: number;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType, duration?: number) => void;
  toasts: ToastItem[];
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined)

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // BoardUI owns the live toast list; the context only forwards the API pages use.
  const showToast = useCallback((message: string, type: ToastType = 'success', duration = 3000) => {
    const id = Math.random().toString(36).substring(2, 9)
    const options = { id, duration: duration || undefined }

    switch (type) {
      case 'success':
        toast.success(message, options)
        break
      case 'error':
        toast.error(message, options)
        break
      case 'warning':
        toast(message, { ...options, status: 'error' })
        break
      case 'info':
      default:
        toast.info(message, options)
        break
    }
  }, [])

  const removeToast = useCallback((id: string) => {
    toast.dismiss(id)
  }, [])

  return (
    <ToastContext.Provider value={{ showToast, toasts: [], removeToast }}>
      {children}
    </ToastContext.Provider>
  )
}

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext)
  if (context === undefined) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}
