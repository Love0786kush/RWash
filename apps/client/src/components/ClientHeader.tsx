// Dashboard header.
//
// The notification bell is an Animate UI DropdownMenu and the alert detail is
// the shared Animate UI Dialog — the third hand-rolled modal in the app is
// gone, so every dialog now behaves the same way.

import React, { useState, useEffect } from 'react'
import { Menu, Bell, BellRing } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useClientAuth } from '../context/ClientAuthContext'
import { useNotifications } from '../hooks/useNotifications'
import { useToast } from '../context/ToastContext'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
} from './ui/dialog'
import { text } from '../lib/size'

interface HeaderProps {
  onMenuClick: () => void;
}

interface AlertItem {
  id: string;
  type: 'status_update' | 'custom';
  title: string;
  message: string;
  time: string;
}

export const ClientHeader: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { customer } = useClientAuth()
  const [alerts, setAlerts] = useState<AlertItem[]>([])
  const [notifOpen, setNotifOpen] = useState(false)
  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null)
  const { permission, requestPermission } = useNotifications()
  const { showToast } = useToast()

  const enableAlerts = async () => {
    const ok = await requestPermission()
    showToast(
      ok ? 'Browser alerts enabled' : 'Browser alerts are blocked. Allow notifications in Chrome.',
      ok ? 'success' : 'warning'
    )
  }

  // Local dismissed alert IDs state
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('dismissed_client_alerts')
      return stored ? JSON.parse(stored) : []
    } catch {
      return []
    }
  })

  // Dark mode removed — always use the website's light palette.
  useEffect(() => {
    localStorage.removeItem('theme')
    document.documentElement.classList.remove('dark')
  }, [])

  const fetchClientAlerts = async () => {
    if (!customer) return
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .or(`customer_id.eq.${customer.id},customer_id.is.null`)
        .order('created_at', { ascending: false })
        .limit(15)

      if (data && !error) {
        const mappedAlerts: AlertItem[] = data
          .map((n: any) => {
            const timeStr = new Date(n.created_at).toLocaleDateString()
            return {
              id: n.id,
              type: 'custom' as const,
              title: n.title,
              message: n.message,
              time: timeStr,
            }
          })
          // Filter out locally dismissed alerts
          .filter((alert) => !dismissedIds.includes(alert.id))

        setAlerts(mappedAlerts)
      }
    } catch (err) {
      console.error('Alert load error:', err)
    }
  }

  // Request browser native push notification permission on mount
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  }, [])

  useEffect(() => {
    fetchClientAlerts()

    if (!customer) return

    // Realtime notification listener to alert client & trigger native push notifications
    const channel = supabase
      .channel('client-realtime-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload: any) => {
          const newNoti = payload.new
          // Check if it belongs to this customer or is public (null)
          if (!newNoti.customer_id || newNoti.customer_id === customer.id) {
            // Trigger browser native push notification
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(newNoti.title, {
                body: newNoti.message,
                icon: '/favicon.ico'
              })
            }
            fetchClientAlerts()
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [customer, dismissedIds])

  // Dismiss a single alert
  const handleDismissAlert = (id: string) => {
    const nextDismissed = [...dismissedIds, id]
    setDismissedIds(nextDismissed)
    localStorage.setItem('dismissed_client_alerts', JSON.stringify(nextDismissed))
  }

  // Clear all current alerts
  const handleClearAll = () => {
    const currentAlertIds = alerts.map((a) => a.id)
    const nextDismissed = Array.from(new Set([...dismissedIds, ...currentAlertIds]))
    setDismissedIds(nextDismissed)
    localStorage.setItem('dismissed_client_alerts', JSON.stringify(nextDismissed))
    setNotifOpen(false)
  }

  return (
    <>
      <header
        className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b px-5 py-4 md:px-6"
        style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
      >
        <button
          onClick={onMenuClick}
          className="rounded-xl p-2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <h2 className="hidden text-sm font-black uppercase tracking-wider lg:block">
          Client Dashboard
        </h2>

        <div className="flex flex-1 items-center justify-end gap-3">
          {permission !== 'granted' && (
            <button
              onClick={enableAlerts}
              className="rounded-xl p-2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
              title="Enable Chrome / Windows alerts"
              aria-label="Enable browser alerts"
            >
              <BellRing className="h-4.5 w-4.5" />
            </button>
          )}

          {/* Notification bell — Animate UI DropdownMenu */}
          <DropdownMenu open={notifOpen} onOpenChange={setNotifOpen}>
            <DropdownMenuTrigger asChild>
              <button
                className="relative rounded-xl p-2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {alerts.length > 0 && (
                  <span
                    className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white"
                    style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
                  >
                    {alerts.length}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-80 p-0">
              <DropdownMenuLabel className="flex items-center justify-between gap-3 px-4 py-3">
                <span>Notifications</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="h-px bg-[var(--theme-border,#E2E8F0)]" />

              {alerts.length === 0 ? (
                <p className={`px-4 py-8 text-center font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
                  No recent updates
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto p-1.5">
                  {alerts.map((a) => (
                    <DropdownMenuItem
                      key={a.id}
                      onSelect={() => {
                        setSelectedAlert(a)
                        setNotifOpen(false)
                      }}
                      className="h-auto items-start gap-2.5 py-2.5"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold">{a.title}</span>
                        <span className={`mt-0.5 block truncate font-medium text-[var(--theme-text2,#334155)] ${text.micro}`}>
                          {a.message}
                        </span>
                        <span className={`mt-0.5 block text-[var(--theme-text2,#334155)] ${text.micro}`}>
                          {a.time}
                        </span>
                      </span>
                    </DropdownMenuItem>
                  ))}
                </div>
              )}

              {alerts.length > 0 && (
                <>
                  <DropdownMenuSeparator className="h-px bg-[var(--theme-border,#E2E8F0)]" />
                  <DropdownMenuItem
                    onSelect={() => {
                      handleClearAll()
                    }}
                    className="justify-center text-[var(--theme-p,#1E293B)]"
                  >
                    Clear all
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* User profile capsule */}
          <div
            className="flex items-center gap-2 border-l pl-3"
            style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
          >
            {customer?.avatar_url ? (
              <img
                src={customer.avatar_url}
                alt="Avatar"
                className="h-8 w-8 rounded-full border object-cover"
                style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
              />
            ) : (
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
              >
                {customer?.name?.substring(0, 2).toUpperCase() || 'CU'}
              </span>
            )}
            <span className="hidden text-xs font-bold sm:inline-block">
              {customer?.name?.split(' ')[0] || 'Customer'}
            </span>
          </div>
        </div>
      </header>

      {/* Alert detail — shared Animate UI Dialog */}
      <Dialog
        open={selectedAlert !== null}
        onOpenChange={(open) => { if (!open) setSelectedAlert(null) }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold tracking-tight">
              {selectedAlert?.title || 'Notification'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 px-6 py-5">
            <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.body}`}>
              {selectedAlert?.message}
            </p>
            <p className={`font-bold uppercase text-[var(--theme-text2,#334155)] ${text.micro}`}>
              Alert date: {selectedAlert?.time}
            </p>
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedAlert(null)}
            >
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (selectedAlert) handleDismissAlert(selectedAlert.id)
                setSelectedAlert(null)
              }}
            >
              Dismiss
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
