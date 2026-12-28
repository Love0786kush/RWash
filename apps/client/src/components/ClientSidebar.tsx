// Dashboard sidebar.
//
// Mobile uses the Animate UI Drawer (slide + drag to dismiss); desktop uses a
// static column. Both render the same `SidebarBody`, so the navigation exists
// exactly once.

import React, { useState, useEffect } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Car, CalendarDays, User, Wrench, CalendarRange, Sparkles, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import {
  Drawer,
  DrawerContent,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
} from './ui/drawer'
import { Button } from './ui/button'
import { SlidingText } from '@animate-ui/react/primitives/texts/sliding'
import { text } from '../lib/size'

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ClientSidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { customer, logout } = useClientAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [businessName, setBusinessName] = useState('RWash')
  const [logoUrl, setLogoUrl] = useState<string | null>(null)

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data } = await supabase
          .from('public_settings')
          .select('business_name, logo_url')
          .eq('id', 1)
          .single()
        if (data) {
          if (data.business_name) setBusinessName(data.business_name)
          if (data.logo_url) setLogoUrl(data.logo_url)
        }
      } catch (err) {
        console.error('ClientSidebar branding fetch error:', err)
      }
    }
    fetchSettings()

    const channel = supabase
      .channel('client-sidebar-branding')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'settings', filter: 'id=eq.1' },
        (payload: any) => {
          if (payload.new) {
            if (payload.new.business_name) setBusinessName(payload.new.business_name)
            if (payload.new.logo_url !== undefined) setLogoUrl(payload.new.logo_url)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const handleLogout = async () => {
    try {
      await logout()
      showToast('Successfully logged out!', 'info')
      navigate('/')
    } catch (err: any) {
      showToast('Logout failed: ' + err.message, 'error')
    }
  }

  const menuItems = [
    { name: 'My Dashboard', path: '/dashboard', icon: <LayoutDashboard className="h-4.5 w-4.5" />, end: true },
    { name: 'My Bookings', path: '/dashboard/bookings', icon: <CalendarDays className="h-4.5 w-4.5" /> },
    { name: 'My Vehicles', path: '/dashboard/vehicles', icon: <Car className="h-4.5 w-4.5" /> },
    { name: 'My Subscriptions', path: '/dashboard/subscriptions', icon: <Sparkles className="h-4.5 w-4.5" /> },
    { name: 'Detailing Packages', path: '/dashboard/packages', icon: <Wrench className="h-4.5 w-4.5" /> },
    { name: 'Schedule Booking', path: '/dashboard/book', icon: <CalendarRange className="h-4.5 w-4.5" /> },
    { name: 'Account Profile', path: '/dashboard/profile', icon: <User className="h-4.5 w-4.5" /> },
  ]

  // One navigation body, rendered by the mobile drawer and the desktop rail.
  const SidebarBody: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div
        className="flex items-center justify-between border-b px-5 py-4"
        style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
      >
        <div className="flex items-center gap-3 overflow-hidden">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Brand Logo"
              className="h-9 w-9 shrink-0 rounded-xl border bg-slate-900 p-0.5 object-contain"
              style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
            />
          ) : (
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--theme-p, #1E293B) 12%, transparent)',
                color: 'var(--theme-p, #1E293B)',
              }}
            >
              <Sparkles className="h-4.5 w-4.5" />
            </span>
          )}
          <span className="max-w-[150px] truncate text-sm font-bold tracking-tight">
            {businessName || 'RWash'}
          </span>
        </div>

        {onNavigate && (
          <button
            onClick={onNavigate}
            className="rounded-lg p-1 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
            aria-label="Close navigation"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        )}
      </div>

      {/* Links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
        {menuItems.map((item) => (
          <NavLink
            key={item.name}
            to={item.path}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-2.5 font-semibold transition-all duration-200 ${
                isActive
                  ? 'border-l-2 bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] text-[var(--theme-p,#1E293B)]'
                  : 'text-[var(--theme-text2,#334155)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)] hover:text-[var(--theme-text,#0F172A)]'
              } ${text.body}`
            }
            style={({ isActive }: any) => ({
              borderColor: isActive ? 'var(--theme-p, #1E293B)' : 'transparent',
            })}
          >
            {item.icon}
            <span>
              <SlidingText text={item.name} direction="up" />
            </span>
          </NavLink>
        ))}
      </nav>

      {/* Account footer — auth state from Animate UI components */}
      <div
        className="border-t p-4"
        style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
      >
        <div className="flex items-center gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full font-display text-[11px] font-black text-white"
            style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
            aria-hidden="true"
          >
            {customer?.avatar_url ? (
              <img src={customer.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              customer?.name?.substring(0, 2).toUpperCase() || 'U'
            )}
          </span>
          <span className="min-w-0">
            <span
              className={`block font-bold uppercase tracking-wider ${text.micro}`}
              style={{ color: 'var(--theme-text2, #334155)' }}
            >
              Logged in as
            </span>
            <span className={`block truncate font-bold ${text.body}`}>
              {customer?.name || 'Customer Account'}
            </span>
          </span>
        </div>

        <Button
          variant="ghost"
          size="md"
          className="mt-3 w-full rounded-xl text-rose-600 hover:bg-rose-500/10"
          onClick={handleLogout}
        >
          Sign Out
        </Button>
      </div>
    </div>
  )

  return (
    <>
      {/* Mobile — Animate UI Drawer */}
      <Drawer direction="left" open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
        <DrawerPortal>
          <DrawerOverlay />
          <DrawerContent className="inset-y-0 left-0 w-72 max-w-[85vw] border-r border-t-0 border-b-0 p-0">
            <DrawerTitle className="sr-only">Dashboard navigation</DrawerTitle>
            <SidebarBody onNavigate={onClose} />
          </DrawerContent>
        </DrawerPortal>
      </Drawer>

      {/* Desktop — static rail */}
      <aside
        className="hidden w-64 shrink-0 border-r lg:block"
        style={{
          borderColor: 'var(--theme-border, #E2E8F0)',
          backgroundColor: 'var(--theme-sidebar-bg, var(--theme-card, #fff))',
        }}
      >
        <SidebarBody />
      </aside>
    </>
  )
}
