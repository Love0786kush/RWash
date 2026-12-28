import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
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
    const apply = () => {
      setModeState(m)
      try { localStorage.setItem(STORAGE_KEY, m) } catch { /* private mode */ }
    }
    // Dark/light mode jaisa reveal: naya mode snapshot top-left (toggle ki
    // jagah) se gol failta hua poori screen (bottom-right tak) khulta hai.
    // View Transitions unsupported ho ya reduced-motion ho to seedha switch.
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as unknown as { startViewTransition?: (cb: () => void) => { ready: Promise<unknown> } }
    if (reduced || typeof doc.startViewTransition !== 'function') {
      apply()
      return
    }
    const transition = doc.startViewTransition(() => flushSync(apply))
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: ['circle(0% at 0% 0%)', 'circle(150% at 0% 0%)'] },
        { duration: 550, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
      )
    }).catch(() => { /* transition skip ho gaya */ })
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
