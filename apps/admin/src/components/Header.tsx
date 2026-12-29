import React, { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  RiMenuLine,
  RiNotification3Line,
  RiGlobalLine,
  RiSmartphoneLine,
  RiVolumeUpLine,
  RiCheckboxCircleLine,
  RiCarLine,
  RiArrowRightLine,
  RiPulseLine,
} from '@remixicon/react'
import { cx } from '@/utils/cx'
import { Avatar } from '@/components/base/avatar/avatar'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Counter } from '@/components/base/badges/counter'
import { Chip, type ChipColor } from '@/components/base/badges/chip'
import { SegmentedControl, SegmentedControlItem } from '@/components/base/segmented-control/segmented-control'
import { ThemeToggle } from '@/components/application/theme/theme-toggle'
import {
  Dropdown,
  DropdownTrigger,
  DropdownPopover,
  DropdownItem,
  DropdownDivider,
} from '@/components/base/dropdown/dropdown'
import { Notification as BoardNotification } from '@/components/base/notification/notification'
import { supabase } from '../lib/supabase'
import { getAdminProfile, loadAdminProfile, subscribeAdminProfile, type AdminProfile } from '../lib/adminProfile'
import { getSettings, patchSocialLinks } from '../lib/settingsCache'
import { useToast } from '../context/ToastContext'
import { playNewBookingAlertSound, requestNotificationPermission, triggerDesktopNotification } from '../utils/audioAlert'

interface HeaderProps {
  onMenuClick: () => void;
}

interface NotificationItem {
  id: string;
  type: 'booking' | 'subscription';
  customerName: string;
  detailName: string;
  status?: string;
  time: string;
  rawTime: string;
}

interface LiveAlertItem {
  id: string;
  customerName: string;
  serviceName: string;
  bookingDate: string;
  bookingTime: string;
}

export const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [platform, setPlatform] = useState<'website' | 'app'>(() => (localStorage.getItem('rwash_admin_platform') as 'website' | 'app') || 'website')

  // Platform preference lives in the database so website and app stay in sync.
  // One shared settings fetch also fills the header branding — no duplicate query.
  const applySettings = (data: any) => {
    if (!data) return
    if (data.business_name) setBusinessName(data.business_name)
    if (data.logo_url !== undefined) setLogoUrl(data.logo_url)
    const saved = data.social_links?.active_platform
    if (saved === 'website' || saved === 'app') {
      localStorage.setItem('rwash_admin_platform', saved)
      setPlatform(saved)
      window.dispatchEvent(new CustomEvent('rwash:platform-change', { detail: saved }))
    }
  }

  useEffect(() => {
    getSettings().then(applySettings).catch(() => {})
    const onUpdated = (e: Event) => applySettings((e as CustomEvent).detail)
    window.addEventListener('rwash:settings-updated', onUpdated)
    return () => window.removeEventListener('rwash:settings-updated', onUpdated)
  }, [])

  const switchPlatform = async (next: 'website' | 'app') => {
    if (next === platform) return
    localStorage.setItem('rwash_admin_platform', next)
    setPlatform(next)
    window.dispatchEvent(new CustomEvent('rwash:platform-change', { detail: next }))
    try {
      await patchSocialLinks({ active_platform: next })
    } catch {
      // Keep the local switch usable even if DB write fails.
    }
    showToast(next === 'app' ? 'Editing Android App settings. Website stays unchanged.' : 'Editing Website settings. App stays unchanged.', 'info')
  }
  const [businessName, setBusinessName] = useState('RWash')
  const [logoUrl, setLogoUrl] = useState<string | null>(null)

  // Notification States
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [dismissedAlerts, setDismissedAlerts] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem('dismissed-alerts') || '[]')
  )
  const [showDropdown, setShowDropdown] = useState(false)
  const [adminProfile, setAdminProfile] = useState<AdminProfile>(() => getAdminProfile())
  const [liveAlert, setLiveAlert] = useState<LiveAlertItem | null>(null)
  const processedAlertIds = useRef<Set<string>>(new Set())

  useEffect(() => {
    loadAdminProfile().then(setAdminProfile).catch(() => {})
    return subscribeAdminProfile(setAdminProfile)
  }, [])

  useEffect(() => {
    // Fetch initial notifications (Recent bookings & recent subscriptions)
    const fetchNotifications = async () => {
      try {
        const [bookingsRes, subsRes] = await Promise.all([
          supabase
            .from('bookings')
            .select(`
              id,
              status,
              created_at,
              booking_date,
              booking_time,
              customers!bookings_customer_id_fk (name),
              services!bookings_service_id_fk (name)
            `)
            .order('created_at', { ascending: false })
            .limit(20),
          supabase
            .from('subscriptions')
            .select(`
              id,
              plan_name,
              created_at,
              customers (name)
            `)
            .order('created_at', { ascending: false })
            .limit(10)
        ])

        const list: NotificationItem[] = []

        if (bookingsRes.data) {
          bookingsRes.data.forEach((b: any) => {
            const custObj = Array.isArray(b.customers) ? b.customers[0] : b.customers
            const servObj = Array.isArray(b.services) ? b.services[0] : b.services

            list.push({
              id: b.id,
              type: 'booking',
              customerName: custObj?.name || 'Client Customer',
              detailName: servObj?.name || 'Car Detailing Pack',
              status: b.status || 'Pending',
              rawTime: b.created_at,
              time: new Date(b.created_at).toLocaleTimeString(undefined, {
                hour: '2-digit',
                minute: '2-digit',
              }),
            })
          })
        }

        if (subsRes.data) {
          subsRes.data.forEach((s: any) => {
            const custObj = Array.isArray(s.customers) ? s.customers[0] : s.customers
            list.push({
              id: s.id,
              type: 'subscription',
              customerName: custObj?.name || 'Subscriber',
              detailName: s.plan_name || 'Detailing Pass',
              status: 'Active',
              rawTime: s.created_at,
              time: new Date(s.created_at).toLocaleTimeString(undefined, {
                hour: '2-digit',
                minute: '2-digit',
              }),
            })
          })
        }

        // Sort combined list by rawTime descending
        list.sort((a, b) => new Date(b.rawTime).getTime() - new Date(a.rawTime).getTime())
        setNotifications(list.slice(0, 15))
      } catch (err) {
        console.error('Notification fetch error:', err)
      }
    }

    fetchNotifications()

    // Live updates come from the realtime channels below — no 7-second polling.

    // Realtime listeners for new bookings (inserts trigger sound, popup banner & desktop notification)
    const channel = supabase
      .channel('bookings-realtime-alerts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bookings' }, async (payload) => {
        try {
          if (processedAlertIds.current.has(payload.new.id)) {
            return
          }
          processedAlertIds.current.add(payload.new.id)

          playNewBookingAlertSound()

          const { data } = await supabase
            .from('bookings')
            .select(`
              id,
              booking_date,
              booking_time,
              customers!bookings_customer_id_fk (name),
              services!bookings_service_id_fk (name)
            `)
            .eq('id', payload.new.id)
            .maybeSingle()

          const custObj = Array.isArray((data as any)?.customers) ? (data as any)?.customers[0] : (data as any)?.customers
          const servObj = Array.isArray((data as any)?.services) ? (data as any)?.services[0] : (data as any)?.services

          const clientName = custObj?.name || 'Client User'
          const serviceName = servObj?.name || 'Car Detailing Pack'
          const bDate = data?.booking_date || payload.new.booking_date || 'Today'
          const bTime = data?.booking_time || payload.new.booking_time || 'Scheduled Slot'

          const alertKey = `${clientName}_${bDate}_${bTime}`
          if (processedAlertIds.current.has(alertKey)) {
            return
          }
          processedAlertIds.current.add(alertKey)

          playNewBookingAlertSound()

          // Set floating alert banner
          setLiveAlert({
            id: payload.new.id,
            customerName: clientName,
            serviceName: serviceName,
            bookingDate: bDate,
            bookingTime: bTime
          })

          showToast(`🚗 NEW BOOKING: ${clientName} - ${serviceName}`, 'success')
          triggerDesktopNotification(
            '🚗 New RWash Booking Received!',
            `Client ${clientName} booked ${serviceName} for ${bDate} at ${bTime}`
          )
        } catch (err) {
          console.error('Realtime notification error:', err)
        }
        fetchNotifications()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings' }, () => {
        fetchNotifications()
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'bookings' }, () => {
        fetchNotifications()
      })
      .subscribe()

    // Dual Channel: Direct WebSocket Broadcast Listener
    const broadcastChannel = supabase
      .channel('app-realtime-broadcast')
      .on('broadcast', { event: 'new_booking_created' }, (payload: any) => {
        try {
          const p = payload.payload || {}
          const cName = p.customer_name || 'Client User'
          const bDate = p.booking_date || 'Today'
          const bTime = p.booking_time || 'Scheduled Slot'

          const alertKey = `${cName}_${bDate}_${bTime}`
          if (processedAlertIds.current.has(alertKey)) {
            return
          }
          processedAlertIds.current.add(alertKey)

          playNewBookingAlertSound()
          setLiveAlert({
            id: 'bc_' + Date.now(),
            customerName: cName,
            serviceName: p.service_name || 'Wash Pack',
            bookingDate: bDate,
            bookingTime: bTime
          })
          showToast(`🚗 NEW BOOKING: ${cName} - ${p.service_name || 'Wash'}`, 'success')
          triggerDesktopNotification(
            '🚗 New RWash Booking Received!',
            `Client ${cName} booked ${p.service_name || 'Wash Pack'} for ${bDate} at ${bTime}`
          )
        } catch (err) {
          console.error('Broadcast notification error:', err)
        }
        fetchNotifications()
      })
      .subscribe()

    // The BoardUI Dropdown handles outside-press dismissal.
    return () => {
      supabase.removeChannel(channel)
      supabase.removeChannel(broadcastChannel)
    }
  }, [])

  const pendingBookingsCount = notifications.filter(n => n.type === 'booking' && n.status === 'Pending').length
  const activeNotifications = notifications.filter(n => !dismissedAlerts.includes(n.id))
  const displayBadgeCount = pendingBookingsCount > 0 ? pendingBookingsCount : activeNotifications.length

  const [notifPerm, setNotifPerm] = useState(() => ('Notification' in window ? Notification.permission : 'granted'))
  const [notifBarDismissed, setNotifBarDismissed] = useState(() => {
    try { return sessionStorage.getItem('rwash_notif_bar_dismissed') === '1' } catch { return false }
  })

  const handleEnableNotif = async () => {
    await requestNotificationPermission()
    if ('Notification' in window) {
      setNotifPerm(Notification.permission)
      if (Notification.permission === 'granted') {
        showToast('Desktop notifications enabled', 'success')
      }
    }
  }

  const statusColor = (status?: string): ChipColor => {
    if (status === 'Completed') return 'lime'
    if (status === 'Confirmed') return 'cyan'
    return 'yellow'
  }

  return (
    <>
      {/* Browser Notification Permission Bar */}
      {notifPerm === 'default' && !notifBarDismissed && (
        <div className="relative z-50 flex flex-wrap items-center justify-between gap-2 bg-button-primary px-4 py-2 font-sans text-text-white shadow-xs sm:px-6">
          <div className="flex items-center gap-2 text-body-2-regular">
            <RiNotification3Line className="size-4 shrink-0 animate-bounce" aria-hidden />
            <span>
              <strong className="text-caption-1-semibold">Enable Desktop Notifications:</strong> Get instant Windows pop-ups whenever a client books a wash slot!
            </span>
          </div>
          <span className="flex shrink-0 items-center gap-2">
            <Button size="xs" variant="secondary" onClick={handleEnableNotif} className="shrink-0">
              Allow Notifications
            </Button>
            <Button size="xs" variant="secondary" aria-label="Dismiss notification reminder" onClick={() => {
              setNotifBarDismissed(true)
              try { sessionStorage.setItem('rwash_notif_bar_dismissed', '1') } catch { /* private mode */ }
            }} className="shrink-0">
              Dismiss
            </Button>
          </span>
        </div>
      )}

      {/* Floating Live Realtime Booking Alert Banner */}
      {liveAlert && (
        <div className="fixed inset-x-4 top-20 z-50 mx-auto max-w-md sm:inset-x-auto sm:end-6 sm:w-full sm:max-w-sm">
          <BoardNotification
            title={
              <span className="flex flex-col gap-1">
                <span className="flex items-center gap-2 text-caption-1-semibold uppercase tracking-widest text-text-tertiary">
                  <RiPulseLine className="size-4 text-accent-500" aria-hidden />
                  Live new booking received
                </span>
                <span className="text-title-3-semibold text-text-primary">{liveAlert.customerName}</span>
              </span>
            }
            description={
              <>
                Booked <strong className="text-text-primary">{liveAlert.serviceName}</strong> for {liveAlert.bookingDate} at {liveAlert.bookingTime}
              </>
            }
            icon={RiCarLine}
            status="success"
            actions={[{
              label: 'View & Manage Booking',
              variant: 'primary',
              onClick: () => {
                setLiveAlert(null)
                navigate(`/bookings?highlightId=${liveAlert.id}`)
              },
            }]}
            onDismiss={() => setLiveAlert(null)}
          />
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-separator-border bg-background-primary-default font-sans backdrop-blur-md" style={{ backgroundColor: 'var(--theme-header-bg, var(--theme-card))' }}>
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-3 py-3 sm:px-4 lg:px-6">
          {/* Left Section: Mobile Menu & Page Title */}
          <div className="flex min-w-0 items-center gap-3">
            <IconButton
              icon={RiMenuLine}
              aria-label="Open navigation menu"
              onClick={onMenuClick}
              className="shrink-0 lg:hidden"
            />
            <h1 className="truncate text-title-2-medium text-text-primary">Admin Control Panel</h1>
          </div>

          {/* Right Section: Platform Scope, Notifications & Profile */}
          <div className="flex shrink-0 items-center gap-2 md:gap-3">
            {/* Website / Android App scope switch */}
            <SegmentedControl
              aria-label="Settings apply to"
              selectedKeys={[platform]}
              onSelectionChange={(keys) => {
                const next = Array.from(keys)[0]
                if (next === 'website' || next === 'app') switchPlatform(next)
              }}
            >
              <SegmentedControlItem id="website" aria-label="Apply settings to website">
                <RiGlobalLine className="size-4 shrink-0" aria-hidden />
                <span className="hidden md:inline">Website</span>
              </SegmentedControlItem>
              <SegmentedControlItem id="app" aria-label="Apply settings to Android app">
                <RiSmartphoneLine className="size-4 shrink-0" aria-hidden />
                <span className="hidden md:inline">App</span>
              </SegmentedControlItem>
            </SegmentedControl>

            {/* Light / Dark mode toggle (gol reveal effect ke saath) */}
            <ThemeToggle appearance="segmented" size="small" />

            {/* Notification Bell Dropdown */}
            <Dropdown isOpen={showDropdown} onOpenChange={setShowDropdown}>
              <DropdownTrigger
                aria-label="View notifications"
                className={cx(
                  'relative inline-flex size-9 shrink-0 items-center justify-center rounded-2lg',
                  'border border-border-button-default bg-background-primary-default text-foreground-icon-primary shadow-xs',
                  'outline-none transition-colors hover:bg-background-primary-hover hover:border-border-button-hover',
                  'focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                )}
              >
                <RiNotification3Line
                  className={cx('size-5', pendingBookingsCount > 0 && 'animate-bounce text-accent-500')}
                  aria-hidden
                />
                {displayBadgeCount > 0 && (
                  <Counter color="primary" className="absolute -end-1 -top-1 min-w-4 rounded-full ring-2 ring-background-primary-default">
                    {displayBadgeCount}
                  </Counter>
                )}
              </DropdownTrigger>

              <DropdownPopover
                aria-label="Booking alerts"
                placement="bottom end"
                offset={4}
                crossOffset={0}
                className="w-80 max-w-[calc(100vw-2rem)] sm:w-96"
              >
                {/* Header Bar */}
                <div className="flex items-center justify-between gap-2 border-b border-separator-border bg-background-secondary-default px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-background-tertiary-default text-foreground-icon-primary">
                      <RiNotification3Line className="size-4" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-2 text-body-medium text-text-primary">
                        Booking Alerts
                        {pendingBookingsCount > 0 && (
                          <Counter color="primary">{pendingBookingsCount} Pending</Counter>
                        )}
                      </h3>
                      <p className="text-caption-1-regular text-text-tertiary">{notifications.length} Total Alerts</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="xs"
                      variant="ghost"
                      leadingIcon={RiVolumeUpLine}
                      title="Test Sound Alert"
                      onClick={() => {
                        playNewBookingAlertSound()
                        showToast('🔊 Live Sound Alert Tested!', 'info')
                      }}
                    >
                      Sound
                    </Button>
                    {activeNotifications.length > 0 && (
                      <Button
                        size="xs"
                        variant="ghost"
                        className="text-text-error-primary"
                        onClick={() => {
                          const allIds = notifications.map(item => item.id)
                          setDismissedAlerts(allIds)
                          localStorage.setItem('dismissed-alerts', JSON.stringify(allIds))
                          showToast('All alerts cleared successfully', 'info')
                        }}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </div>

                {/* List Container */}
                <div className="max-h-80 divide-y divide-separator-border overflow-y-auto">
                  {activeNotifications.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
                      <div className="flex size-12 items-center justify-center rounded-2lg bg-notification-success-background text-notification-success-foreground">
                        <RiCheckboxCircleLine className="size-6" aria-hidden />
                      </div>
                      <h4 className="text-body-medium text-text-primary">All Detailing Clear!</h4>
                      <p className="max-w-xs text-body-2-regular text-text-tertiary">
                        No unread wash alerts. New client bookings will pop up here live!
                      </p>
                    </div>
                  ) : (
                    activeNotifications.map((n) => (
                      <DropdownItem
                        key={n.id}
                        className="gap-3 border-s-2 border-accent-500 px-4 py-3.5"
                        onSelect={() => {
                          setShowDropdown(false)
                          const updated = [...dismissedAlerts, n.id]
                          setDismissedAlerts(updated)
                          localStorage.setItem('dismissed-alerts', JSON.stringify(updated))
                          if (n.type === 'booking') {
                            navigate(`/bookings?highlightId=${n.id}`)
                          } else {
                            navigate('/subscriptions')
                          }
                        }}
                      >
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-2lg border border-border-button-default bg-background-tertiary-default text-foreground-icon-primary">
                          <RiCarLine className="size-5" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-body-medium text-text-primary">
                            <span className="flex min-w-0 items-center gap-2 truncate">
                              <span className="truncate">{n.customerName}</span>
                              <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent-500" />
                            </span>
                            <span className="shrink-0 text-caption-1-regular text-text-tertiary" dir="auto">{n.time}</span>
                          </div>
                          <p className="truncate text-body-2-regular text-text-secondary">{n.detailName}</p>
                          <div className="mt-1.5">
                            <Chip variant="caption" color={statusColor(n.status)} className="uppercase">
                              {n.status || 'New Order'}
                            </Chip>
                          </div>
                        </div>
                      </DropdownItem>
                    ))
                  )}
                </div>

                <DropdownDivider />

                {/* Footer Bar */}
                <div className="p-2.5">
                  <Button
                    variant="primary"
                    size="small"
                    trailingIcon={RiArrowRightLine}
                    className="w-full"
                    onClick={() => {
                      setShowDropdown(false)
                      navigate('/bookings')
                    }}
                  >
                    View All Bookings
                  </Button>
                </div>
              </DropdownPopover>
            </Dropdown>

            {/* Profile Avatar Pill */}
            <div className="flex items-center gap-2.5 border-s border-separator-border ps-2">
              <Avatar
                size="sm"
                src={adminProfile.avatar_url || undefined}
                initials={(adminProfile.display_name || 'A').slice(0, 1).toUpperCase()}
                alt="Admin"
              />
              <span className="hidden text-body-medium text-text-primary sm:inline">
                {adminProfile.display_name || 'Admin'}
              </span>
            </div>
          </div>
        </div>
      </header>
    </>
  )
}
