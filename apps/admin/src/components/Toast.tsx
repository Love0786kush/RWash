import React from 'react'
import { Toaster } from '@/components/base/toast/toast'
import { useToast } from '../context/ToastContext'

export const Toast: React.FC = () => null

export const ToastContainer: React.FC = () => {
  useToast()
  return <Toaster position="bottom-right" limit={4} duration={4000} />
}
