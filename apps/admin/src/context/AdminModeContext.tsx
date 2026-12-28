import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useToast } from './ToastContext'
import { playAlert } from '../utils/audioAlert'
import { Button } from '@/components/base/buttons/button'

export type AdminMode = 'admin' | 'washer'

const STORAGE_KEY = 'rwash_admin_mode'

const AdminModeContext = createContext<{ mode: AdminMode; setMode: (m: AdminMode) => void }>({
  mode: 'admin',
  setMode: () => {},
})

const VALID: AdminMode[] = ['admin', 'washer']

export const AdminModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<AdminMode>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw && VALID.includes(raw as AdminMode) ? (raw as AdminMode) : 'admin'
    } catch {
      return 'admin'
    }
  })

  const setMode = useCallback((m: AdminMode) => {
    setModeState(m)
    try { localStorage.setItem(STORAGE_KEY, m) } catch { /* private mode */ }
  }, [])

  const value = useMemo(() => ({ mode, setMode }), [mode, setMode])

  return <AdminModeContext.Provider value={value}>{children}</AdminModeContext.Provider>
}

export function useAdminMode(): { mode: AdminMode; setMode: (m: AdminMode) => void } {
  return useContext(AdminModeContext)
}

/**
 * Live alerts for the admin layout: new customer, new washer (staff),
 * new booking, new document upload, new withdrawal.
 * Dialogs are dismissible; sound is opt-in and persisted.
 */
export const LiveAdminAlerts: React.FC = () => {
  const { showToast } = useToast()
  const [sound, setSound] = useState(false)
  const seenRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    try { setSound(localStorage.getItem('rwash_washer_sound') === 'on') } catch { /* ignore */ }
    const channel = supabase.channel('live-admin-alerts')
    const onInsert = (kind: string, label: string) => (payload: any) => {
      const id = String(payload?.new?.id ?? '')
      if (!id || seenRef.current.has(id)) return
      seenRef.current.add(id)
      if (sound) playAlert()
      showToast(label, 'success')
    }
    channel
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'customers' }, onInsert('customer', 'New customer registered'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bookings' }, onInsert('booking', 'New booking received'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'staff' }, onInsert('washer', 'New washer added'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'staff_documents' }, onInsert('document', 'New washer document uploaded'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'withdrawal_requests' }, onInsert('withdrawal', 'New withdrawal request'))
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [sound, showToast])

  return null
}
