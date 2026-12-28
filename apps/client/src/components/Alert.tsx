// Inline alert banner.
//
// Sizing comes from the shared scale in `lib/size.ts`.

import React from 'react'
import { CheckCircle2, AlertCircle, AlertTriangle, X } from 'lucide-react'
import { radius, text } from '../lib/size'

interface AlertProps {
  type: 'success' | 'error' | 'warning';
  message: string;
  onClose?: () => void;
}

export const Alert: React.FC<AlertProps> = ({ type, message, onClose }) => {
  const styles = {
    success: {
      bg: 'bg-emerald-50 border-emerald-100 text-emerald-800',
      icon: <CheckCircle2 className="flex-shrink-0 h-5 w-5 text-emerald-500" aria-hidden="true" />,
    },
    error: {
      bg: 'bg-rose-50 border-rose-100 text-rose-800',
      icon: <AlertCircle className="flex-shrink-0 h-5 w-5 text-rose-500" aria-hidden="true" />,
    },
    warning: {
      bg: 'bg-amber-50 border-amber-100 text-amber-800',
      icon: <AlertTriangle className="flex-shrink-0 h-5 w-5 text-amber-500" aria-hidden="true" />,
    },
  }

  const current = styles[type] || styles.warning

  return (
    <div className={`flex items-start gap-3 border p-4 animate-fade-in ${radius.md} ${current.bg}`} role="alert">
      {current.icon}
      <div className="grow">
        <p className={`font-semibold leading-5 ${text.body}`}>{message}</p>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="rounded p-0.5 text-slate-400 transition-colors hover:bg-black/5 hover:text-slate-650"
          aria-label="Close alert"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
