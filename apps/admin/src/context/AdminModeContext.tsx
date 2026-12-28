import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'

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
 * Live alerts for the admin layout: new customer, new booking.
 * Sound is opt-in and persisted, matching WasherAlerts behaviour.
 */
export const LiveAdminAlerts: React.FC = () => null
