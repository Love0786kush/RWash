// Toast notifications.
//
// Sizing comes from the shared scale in `lib/size.ts`.

import React from 'react'
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react'
import { useToast, ToastItem } from '../context/ToastContext'
import { radius, text } from '../lib/size'

interface ToastProps {
  toast: ToastItem;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onClose }) => {
  const styles = {
    success: {
      bg: 'bg-emerald-50 border-emerald-200 text-emerald-800',
      icon: <CheckCircle2 className="h-5 w-5 text-emerald-500" aria-hidden="true" />,
    },
    error: {
      bg: 'bg-rose-50 border-rose-200 text-rose-800',
      icon: <AlertCircle className="h-5 w-5 text-rose-500" aria-hidden="true" />,
    },
    warning: {
      bg: 'bg-amber-50 border-amber-200 text-amber-800',
      icon: <AlertTriangle className="h-5 w-5 text-amber-500" aria-hidden="true" />,
    },
    info: {
      bg: 'bg-sky-50 border-sky-200 text-sky-800',
      icon: <Info className="h-5 w-5 text-sky-500" aria-hidden="true" />,
    },
  }

  const currentStyle = styles[toast.type] || styles.info

  return (
    <div
      className={`flex w-full max-w-sm items-start gap-3 border p-4 backdrop-blur-md animate-slide-up transition-all duration-300 md:w-80 ${radius.md} ${currentStyle.bg}`}
      role="alert"
    >
      <div className="mt-0.5 flex-shrink-0">{currentStyle.icon}</div>
      <div className="grow">
        <p className={`font-semibold leading-5 ${text.bodyLg}`}>{toast.message}</p>
      </div>
      <button
        onClick={onClose}
        className="ml-2 flex-shrink-0 rounded-lg p-0.5 text-slate-400 transition-colors hover:bg-black/5 hover:text-slate-600 focus:outline-none"
        aria-label="Close notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToast()

  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-5 right-5 z-55 flex max-w-full flex-col gap-3 px-4 md:px-0">
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          toast={toast}
          onClose={() => removeToast(toast.id)}
        />
      ))}
    </div>
  )
}
