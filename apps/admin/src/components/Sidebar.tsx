import React, { useState, useEffect, type ComponentType } from 'react'
import { NavLink } from 'react-router-dom'
import {
  RiDashboardLine,
  RiCalendarLine,
  RiCarLine,
  RiPriceTag3Line,
  RiTeamLine,
  RiUserStarLine,
  RiSmartphoneLine,
  RiShieldCheckLine,
  RiSparkling2Line,
  RiImageLine,
  RiBarChartLine,
  RiNotification3Line,
  RiSettings3Line,
  RiMegaphoneLine,
  RiMapPinLine,
  RiBrushLine,
  RiUserLine,
  RiSettingsLine,
  RiArrowRightSLine,
  RiCloseLine,
  RiLogoutBoxLine,
  RiFileShieldLine,
  RiWalletLine,
} from '@remixicon/react'
import { cx } from '@/utils/cx'
import { Avatar } from '@/components/base/avatar/avatar'
import { IconButton } from '@/components/base/buttons/icon-button'
import { supabase } from '../lib/supabase'
import { getSettings } from '../lib/settingsCache'
import { getAdminProfile, loadAdminProfile, subscribeAdminProfile, type AdminProfile } from '../lib/adminProfile'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useAdminMode, type AdminMode } from '../context/AdminModeContext'

type NavIcon = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem { name: string; path: string; icon: NavIcon }

const menuSections: { label: string; items: NavItem[] }[] = [
  {
    label: 'Main',
    items: [
      { name: 'Dashboard', path: '/', icon: RiDashboardLine },
      { name: 'Bookings', path: '/bookings', icon: RiCalendarLine },
    ],
  },
  {
    label: 'Partnership',
    items: [
      { name: 'Washers', path: '/washers', icon: RiUserStarLine },
      { name: 'Washer Documents', path: '/washer-documents', icon: RiFileShieldLine },
      { name: 'Washer Map', path: '/washer-map', icon: RiMapPinLine },
      { name: 'Washer Wallet', path: '/washer-wallet', icon: RiWalletLine },
      { name: 'Washer Push', path: '/washer-push', icon: RiNotification3Line },
      { name: 'Devices', path: '/devices', icon: RiSmartphoneLine },
    ],
  },
  {
    label: 'Customers',
    items: [
      { name: 'Customers', path: '/customers', icon: RiTeamLine },
      { name: 'Subscriptions', path: '/subscriptions', icon: RiShieldCheckLine },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { name: 'Services', path: '/services', icon: RiCarLine },
      { name: 'Categories', path: '/categories', icon: RiPriceTag3Line },
      { name: 'Offers', path: '/offers', icon: RiSparkling2Line },
    ],
  },
  {
    label: 'Marketing',
    items: [
      { name: 'Banners', path: '/banners', icon: RiImageLine },
      { name: 'Ads', path: '/ads', icon: RiMegaphoneLine },
      { name: 'Service Area', path: '/service-area', icon: RiMapPinLine },
      { name: 'Logos', path: '/logos', icon: RiBrushLine },
    ],
  },
  {
    label: 'System',
    items: [
      { name: 'Reports', path: '/reports', icon: RiBarChartLine },
      { name: 'Push Notifications', path: '/push-notifications', icon: RiNotification3Line },
      { name: 'Settings', path: '/settings', icon: RiSettings3Line },
    ],
  },
]

const menuItems: NavItem[] = menuSections.flatMap((s) => s.items)

/** Washer mode: Dashboard + Bookings (common) ke saath washer section alag se khulta hai. */
const WASHER_ALLOWED = new Set(['/', '/bookings', '/washers', '/washer-documents', '/washer-map', '/washer-wallet', '/washer-push', '/devices'])

type ModeMeta = { id: AdminMode; label: string; icon: NavIcon }
const MODES: ModeMeta[] = [
  { id: 'admin', label: 'Admin', icon: RiSettingsLine },
  { id: 'washer', label: 'Washer', icon: RiUserStarLine },
]

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { user, signOut } = useAuth()
  const { showToast } = useToast()
  const { mode, setMode } = useAdminMode()
  const [isHovered, setIsHovered] = useState(false)
  const [businessName, setBusinessName] = useState('RWash â€“ The Art of Detailing at Your Doorstep')
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [adminProfile, setAdminProfile] = useState<AdminProfile>(() => getAdminProfile())

  useEffect(() => {
    loadAdminProfile().then(setAdminProfile).catch(() => {})
    const unsub = subscribeAdminProfile(setAdminProfile)
    const fetchSettings = async () => {
      try {
        const data = await getSettings()
        if (data) {
          setBusinessName(data.business_name || 'RWash')
          setLogoUrl(data.social_links?.favicon_url || data.logo_url)
        }
      } catch {
        // Cached branding stays on screen if the read fails.
      }
    }
    fetchSettings()

    const channel = supabase
      .channel('admin-sidebar-branding')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'settings', filter: 'id=eq.1' },
        (payload: any) => {
          if (payload.new) {
            if (payload.new.business_name) setBusinessName(payload.new.business_name)
            if (payload.new.social_links?.favicon_url || payload.new.logo_url) {
              setLogoUrl(payload.new.social_links?.favicon_url || payload.new.logo_url)
            }
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
      unsub()
    }
  }, [])

  // Nav click: desktop par sidebar persistent rehta hai (sirf section badla),
  // mobile par drawer band ho jata hai.
  const handleNavClick = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) onClose()
  }

  const handleLogout = async () => {
    try {
      await signOut()
      showToast('Logged out successfully', 'info')
    } catch (err: any) {
      showToast('Failed to log out: ' + err.message, 'error')
    }
  }

  const showExpanded = isHovered || isOpen
  const initials = (adminProfile.display_name || 'A').slice(0, 1).toUpperCase()

  return (
    <aside
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={cx(
        'fixed inset-y-0 start-0 z-40 flex h-full max-w-[85vw] shrink-0 flex-col justify-between overflow-hidden',
        'border-e border-separator-border bg-background-secondary-default font-sans',
        'transition-[width,transform] duration-300 ease-in-out lg:static lg:translate-x-0',
        isOpen ? 'w-64 translate-x-0' : cx('-translate-x-full', showExpanded ? 'w-64' : 'w-20'),
      )}
      style={{ backgroundColor: 'var(--theme-sidebar-bg, var(--theme-bg))' }}
    >
      {/* Branding */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-separator-border px-4 py-5">
        <div className="flex min-w-0 items-center gap-3">
          {logoUrl ? (
            <Avatar size="lg" src={logoUrl} alt="Logo" className="size-10 shrink-0 rounded-2lg" />
          ) : (
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2lg bg-button-primary text-text-white shadow-xs">
              <RiCarLine className="size-5" aria-hidden />
            </div>
          )}
          <div
            className={cx(
              'flex min-w-0 flex-col transition-[max-width,opacity,filter] duration-300 ease-in-out',
              showExpanded ? 'max-w-40 opacity-100 blur-0' : 'max-w-0 overflow-hidden opacity-0 blur-[3px]',
            )}
          >
            <span className="truncate text-body-medium text-text-primary">{businessName || 'RWash'}</span>
            <span className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">
              Detailer Workspace
            </span>
          </div>
        </div>

        {/* Mobile close */}
        <IconButton
          icon={RiCloseLine}
          size="small"
          aria-label="Close sidebar"
          onClick={onClose}
          className="shrink-0 lg:hidden"
        />
      </div>

      {/* Mode selector — Admin / Washer */}
      <div className="shrink-0 border-b border-separator-border px-3.5 py-3">
        <div
          className="flex items-center gap-1 rounded-2xl border border-border-button-default bg-background-primary-default p-1"
          role="tablist"
          aria-label="Panel mode"
        >
          {MODES.map((m) => {
            const Icon = m.icon
            const active = mode === m.id
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={m.label}
                onClick={() => setMode(m.id)}
                className={cx(
                  'flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-body-2-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                  active
                    ? 'bg-button-primary text-text-white shadow-xs'
                    : 'text-text-secondary hover:bg-background-primary-hover hover:text-text-primary',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span
                  className={cx(
                    'min-w-0 truncate whitespace-nowrap transition-[max-width,opacity] duration-300',
                    showExpanded ? 'max-w-24 opacity-100' : 'max-w-0 overflow-hidden opacity-0',
                  )}
                >
                  {m.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-4">
        <div className="flex flex-col gap-5">
          {menuSections
            .map((section) => ({
              ...section,
              items: section.items.filter((item) => {
                // Admin mode me washer section nahi hai; washer section
                // sirf Washer mode me alag se khulta hai.
                return mode === 'washer' ? WASHER_ALLOWED.has(item.path) : !WASHER_ALLOWED.has(item.path)
              }),
            }))
            .filter((section) => section.items.length > 0)
            .map((section) => (
            <div key={section.label}>
              <p
                className={cx(
                  'px-3 pb-1.5 text-caption-1-semibold uppercase tracking-widest text-text-tertiary transition-[max-width,opacity] duration-300',
                  showExpanded ? 'max-w-40 opacity-100' : 'max-w-0 overflow-hidden opacity-0',
                )}
              >
                {section.label}
              </p>
              <div className="flex flex-col gap-1.5">
                {section.items.map((item) => (
                  <NavLink
                    key={item.name}
                    to={item.path}
                    onClick={handleNavClick}
                    title={item.name}
                    className={({ isActive }) =>
                      cx(
                        'group flex items-center gap-3.5 rounded-2lg px-3.5 py-3 text-body-medium outline-none',
                        'transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                        isActive
                          ? 'bg-button-primary text-text-white shadow-xs'
                          : 'text-text-secondary hover:bg-background-primary-hover hover:text-text-primary',
                      )
                    }
                  >
                    {({ isActive }) => {
                      const Icon = item.icon
                      return (
                        <>
                          <Icon
                            className={cx(
                              'size-5 shrink-0',
                              isActive
                                ? 'text-text-white'
                                : 'text-foreground-icon-secondary group-hover:text-foreground-icon-primary',
                            )}
                            aria-hidden
                          />
                          <span
                            className={cx(
                              'flex-1 whitespace-nowrap text-start transition-[max-width,opacity,filter] duration-300 ease-in-out',
                              showExpanded ? 'max-w-40 opacity-100 blur-0' : 'max-w-0 overflow-hidden opacity-0 blur-[3px]',
                            )}
                          >
                            {item.name}
                          </span>
                          {showExpanded && (
                            <RiArrowRightSLine className="size-4 shrink-0 text-current opacity-60 rtl:rotate-180" aria-hidden />
                          )}
                        </>
                      )
                    }}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>

      {/* Profile card & logout */}
      <div className="shrink-0 overflow-hidden border-t border-separator-border bg-background-secondary-default p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar
              size="md"
              src={adminProfile.avatar_url || undefined}
              initials={initials}
              alt="Admin"
              className="shrink-0"
            />
            <div
              className={cx(
                'flex min-w-0 flex-col transition-[max-width,opacity,filter] duration-300 ease-in-out',
                showExpanded ? 'max-w-40 opacity-100 blur-0' : 'max-w-0 overflow-hidden opacity-0 blur-[3px]',
              )}
            >
              <span className="truncate text-body-medium text-text-primary">{adminProfile.display_name || 'Admin'}</span>
              <span className="truncate text-caption-1-regular text-text-tertiary" dir="auto" title={user?.email}>
                {user?.email || 'admin@rwash.com'}
              </span>
            </div>
          </div>

          {showExpanded && (
            <IconButton
              icon={RiLogoutBoxLine}
              size="small"
              aria-label="Sign out"
              onClick={handleLogout}
              title="Sign Out"
              className="shrink-0 text-text-error-primary"
            />
          )}
        </div>
      </div>
    </aside>
  )
}
