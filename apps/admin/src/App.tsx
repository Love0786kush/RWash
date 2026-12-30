import React, { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { DirectionProvider } from '@/components/foundations/direction/direction'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { ToastContainer } from './components/Toast'
import { Sidebar } from './components/Sidebar'
import { Header } from './components/Header'
import { WasherAlerts } from './components/WasherAlerts'
import { AdminModeProvider, LiveAdminAlerts, useAdminMode } from './context/AdminModeContext'
import { FullPageSpinner, Spinner } from './components/Spinner'
import { useAdminAuth } from './hooks/useAdminAuth'

// Admin Pages (lazy: each route ships as its own chunk)
const Login = React.lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })))
const Dashboard = React.lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })))
const Bookings = React.lazy(() => import('./pages/Bookings').then((m) => ({ default: m.Bookings })))
const Services = React.lazy(() => import('./pages/Services').then((m) => ({ default: m.Services })))
const Categories = React.lazy(() => import('./pages/Categories').then((m) => ({ default: m.Categories })))
const Customers = React.lazy(() => import('./pages/Customers').then((m) => ({ default: m.Customers })))
const Banners = React.lazy(() => import('./pages/Banners').then((m) => ({ default: m.Banners })))
const Ads = React.lazy(() => import('./pages/Ads').then((m) => ({ default: m.Ads })))
const ServiceArea = React.lazy(() => import('./pages/ServiceArea').then((m) => ({ default: m.ServiceArea })))
const Logos = React.lazy(() => import('./pages/Logos').then((m) => ({ default: m.Logos })))
const Settings = React.lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))
const Reports = React.lazy(() => import('./pages/Reports').then((m) => ({ default: m.Reports })))
const Subscriptions = React.lazy(() => import('./pages/Subscriptions').then((m) => ({ default: m.Subscriptions })))
const Offers = React.lazy(() => import('./pages/Offers').then((m) => ({ default: m.Offers })))
const WasherDashboard = React.lazy(() => import('./pages/WasherDashboard').then((m) => ({ default: m.WasherDashboard })))
const Washers = React.lazy(() => import('./pages/Washers').then((m) => ({ default: m.Washers })))
const WasherDocuments = React.lazy(() => import('./pages/WasherDocuments').then((m) => ({ default: m.WasherDocuments })))
const WasherMap = React.lazy(() => import('./pages/WasherMap').then((m) => ({ default: m.WasherMap })))
const WasherWallet = React.lazy(() => import('./pages/WasherWallet').then((m) => ({ default: m.WasherWallet })))
const WasherPush = React.lazy(() => import('./pages/WasherPush').then((m) => ({ default: m.WasherPush })))
const Devices = React.lazy(() => import('./pages/Devices').then((m) => ({ default: m.Devices })))
const Campaigns = React.lazy(() => import('./pages/Campaigns').then((m) => ({ default: m.Campaigns })))

/** '/' dashboard mode ke hisaab se: Admin mode = admin dashboard,
 *  Washer mode = alag washer dashboard. */
const DashboardSwitch: React.FC = () => {
  const { mode } = useAdminMode()
  return mode === 'washer' ? <WasherDashboard /> : <Dashboard />
}

const ProtectedLayout: React.FC = () => {
  const { user, loading } = useAuth()
  const { isAdmin, loading: roleLoading, error: roleError } = useAdminAuth()
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const { pathname } = useLocation()
  const reduceMotion = useReducedMotion()

  if (loading || roleLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background-full font-sans">
        <div className="flex flex-col items-center gap-3">
          <Spinner size="large" />
          <p className="text-body-medium text-text-secondary">Loading RWash…</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background-full p-6 text-center font-sans">
        <div className="flex flex-col gap-2">
          <p className="text-title-2-medium text-text-primary">Access denied</p>
          <p className="text-body-regular text-text-secondary">{roleError || 'Admin role required.'}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background-full font-sans" style={{ backgroundColor: 'var(--theme-bg)' }}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-background-full" style={{ backgroundColor: 'var(--theme-bg)' }}>
        {sidebarOpen && (
          <div
            className="pointer-events-none absolute inset-0 z-30 bg-text-primary/10 backdrop-blur-[1px] lg:hidden"
            aria-hidden="true"
          />
        )}
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 bg-background-full px-4 py-4 sm:px-5 sm:py-5 lg:px-8 lg:py-6" style={{ backgroundColor: 'var(--theme-bg)' }}>
          <div className="mx-auto w-full max-w-[1600px] space-y-4 font-sans">
            <WasherAlerts /><LiveAdminAlerts />
            {/* Section change bina full-page refresh: layout/sidebar wahi
                rehta hai, naya section turant fade-in hota hai — purana
                section exit-blank gap nahi deta. */}
            <motion.div
              key={pathname}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: reduceMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <Outlet />
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  )
}

import { supabase } from './supabaseClient'
import { getSettings } from './lib/settingsCache'
import { applyTheme } from './utils/themeHelper'

const AppContent: React.FC = () => {
  const { user, loading } = useAuth()

  React.useEffect(() => {
    const loadSettings = async () => {
      try {
        const data = await getSettings()

        const themeConfig = data?.social_links?.theme_config
        const themeColor = data?.social_links?.theme_color
        if (themeConfig) applyTheme(themeConfig)
        else if (themeColor) applyTheme(themeColor)
        else applyTheme('SkyBlue')

        if (data) {
          if (data.business_name) {
            document.title = `${data.business_name} – Admin Control Panel`
          }
          const faviconUrl = data.social_links?.favicon_url || data.logo_url
          if (faviconUrl) {
            let faviconLink = document.querySelector("link[rel*='icon']") as HTMLLinkElement
            if (!faviconLink) {
              faviconLink = document.createElement('link')
              faviconLink.rel = 'icon'
              document.head.appendChild(faviconLink)
            }
            faviconLink.href = faviconUrl
          }
        }
      } catch (err) {
        console.error('Failed to load admin settings:', err)
      }
    }

    loadSettings()

    const channel = supabase
      .channel('admin-theme-listener')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'settings', filter: 'id=eq.1' },
        (payload: any) => {
          if (payload.new) {
            if (payload.new.social_links?.theme_config) {
              applyTheme(payload.new.social_links.theme_config)
            } else if (payload.new.social_links?.theme_color) {
              applyTheme(payload.new.social_links.theme_color)
            }
            if (payload.new.business_name) {
              document.title = `${payload.new.business_name} – Admin Control Panel`
            }
            if (payload.new.logo_url) {
              let faviconLink = document.querySelector("link[rel*='icon']") as HTMLLinkElement
              if (faviconLink) faviconLink.href = payload.new.logo_url
            }
          }
        }
      )
      .subscribe()

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'rwash_theme_config' && e.newValue) {
        try { applyTheme(JSON.parse(e.newValue), false) } catch { /* ignore invalid cache */ }
      }
      if (e.key === 'theme') {
        localStorage.removeItem('theme')
        document.documentElement.classList.remove('dark')
      }
    }
    window.addEventListener('storage', onStorage)

    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  if (loading) {
    return <FullPageSpinner />
  }

  return (
    <React.Suspense
      fallback={(
        <div className="flex items-center justify-center py-16" aria-busy="true">
          <Spinner size="large" />
        </div>
      )}
    >
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" replace /> : <Login />}
      />

      <Route element={<ProtectedLayout />}>
        <Route path="/" element={<DashboardSwitch />} />
        <Route path="/bookings" element={<Bookings />} />
        <Route path="/washers" element={<Washers />} />
        <Route path="/washer-documents" element={<WasherDocuments />} />
        <Route path="/washer-map" element={<WasherMap />} />
        <Route path="/washer-wallet" element={<WasherWallet />} />
<Route path="/washer-push" element={<WasherPush />} />
        <Route path="/devices" element={<Devices />} />
        <Route path="/services" element={<Services />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/banners" element={<Banners />} />
        <Route path="/videos" element={<Navigate to="/ads" replace />} />
        <Route path="/ads" element={<Ads />} />
        <Route path="/service-area" element={<ServiceArea />} />
        <Route path="/logos" element={<Logos />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/offers" element={<Offers />} />
        <Route path="/push-notifications" element={<Campaigns />} />
        <Route path="/campaigns" element={<Campaigns />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </React.Suspense>
  )
}

const App: React.FC = () => {
  return (
    <DirectionProvider locale="en-US">
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <AdminModeProvider>
              <AppContent />
            </AdminModeProvider>
            <ToastContainer />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </DirectionProvider>
  )
}

export default App

