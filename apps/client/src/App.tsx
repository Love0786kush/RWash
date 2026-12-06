import React, { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { ClientAuthProvider, useClientAuth } from './context/ClientAuthContext'
import { ToastProvider } from './context/ToastContext'
import { ToastContainer } from './components/Toast'
import { ClientSidebar } from './components/ClientSidebar'
import { ClientHeader } from './components/ClientHeader'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { FullPageSpinner } from './components/Spinner'
import { Car } from 'lucide-react'
import { CookieConsent } from './components/CookieConsent'

// Landing page stays eager for the fastest first paint.
import { Home } from './pages/Home'

// Every other route is lazy-loaded so the entry bundle stays small.
const PublicServices = React.lazy(() => import('./pages/PublicServices').then((m) => ({ default: m.PublicServices })))
const PublicBooking = React.lazy(() => import('./pages/PublicBooking').then((m) => ({ default: m.PublicBooking })))
const PublicAbout = React.lazy(() => import('./pages/PublicAbout').then((m) => ({ default: m.PublicAbout })))
const PublicContact = React.lazy(() => import('./pages/PublicContact').then((m) => ({ default: m.PublicContact })))
const PrivacyPolicy = React.lazy(() => import('./pages/PrivacyPolicy').then((m) => ({ default: m.PrivacyPolicy })))
const TermsConditions = React.lazy(() => import('./pages/TermsConditions').then((m) => ({ default: m.TermsConditions })))
const ClientLogin = React.lazy(() => import('./pages/ClientLogin').then((m) => ({ default: m.ClientLogin })))
const ClientSignup = React.lazy(() => import('./pages/ClientSignup').then((m) => ({ default: m.ClientSignup })))
const ClientSetupProfile = React.lazy(() => import('./pages/ClientSetupProfile').then((m) => ({ default: m.ClientSetupProfile })))
const ResetPassword = React.lazy(() => import('./pages/ResetPassword').then((m) => ({ default: m.ResetPassword })))
const ClientDashboard = React.lazy(() => import('./pages/ClientDashboard').then((m) => ({ default: m.ClientDashboard })))
const ClientBookings = React.lazy(() => import('./pages/ClientBookings').then((m) => ({ default: m.ClientBookings })))
const ClientVehicles = React.lazy(() => import('./pages/ClientVehicles').then((m) => ({ default: m.ClientVehicles })))
const ClientProfile = React.lazy(() => import('./pages/ClientProfile').then((m) => ({ default: m.ClientProfile })))
const ClientPackages = React.lazy(() => import('./pages/ClientPackages').then((m) => ({ default: m.ClientPackages })))
const ClientBookNow = React.lazy(() => import('./pages/ClientBookNow').then((m) => ({ default: m.ClientBookNow })))
const ClientSubscriptions = React.lazy(() => import('./pages/ClientSubscriptions').then((m) => ({ default: m.ClientSubscriptions })))

interface LayoutProps {
  children: React.ReactNode;
}

const PublicLayout: React.FC<LayoutProps> = ({ children }) => {
  return (
    <div className="flex flex-col min-h-screen bg-[#FFF8F0] dark:bg-[#120702] text-[#3D1E0B] dark:text-[#FFF5EB] font-sans transition-colors duration-300">
      <Navbar />
      <main className="flex-grow py-8 pt-28 bg-[#FFF8F0] dark:bg-[#120702]">
        {children}
      </main>
      <Footer />
    </div>
  )
}

const ClientLayout: React.FC<LayoutProps> = ({ children }) => {
  const { user, customer, isProfileComplete, logout, loading } = useClientAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  if (loading) {
    return <FullPageSpinner />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (!isProfileComplete) {
    return <Navigate to="/setup-profile" replace />
  }

  if (customer && customer.status === 'Suspended') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-amber-50 dark:bg-[#120702] p-6 text-center font-sans">
        <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-3xl flex items-center justify-center border border-rose-100 shadow-sm mx-auto mb-4">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h1 className="text-xl font-extrabold text-[#3D1E0B] dark:text-white">Account Suspended</h1>
        <p className="text-xs text-slate-500 max-w-sm mt-2">
          Your client portal access has been suspended by the administrator. Please reach out to customer support to resolve this issue.
        </p>
        <button
          onClick={() => logout()}
          className="mt-6 px-6 py-3 bg-[#381403] hover:bg-[#210E04] text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-dvh bg-[#FFF8F0] dark:bg-[#120702] text-[#3D1E0B] dark:text-[#FFF5EB] overflow-hidden font-sans transition-colors duration-300">
      <ClientSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex flex-col flex-1 overflow-hidden">
        <ClientHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto px-6 py-6 bg-[#FFF8F0] dark:bg-[#120702]">
          <div className="max-w-5xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  )
}

import { supabase } from './supabaseClient'
import { applyTheme } from './utils/themeHelper'

const AppContent: React.FC = () => {
  const { user, isProfileComplete, loading } = useClientAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showSplash, setShowSplash] = useState(true)
  const [progress, setProgress] = useState(0)

  // Auto-redirect authenticated user based on database verification
  useEffect(() => {
    if (user) {
      if (location.pathname === '/login' || location.pathname === '/signup' || window.location.hash.includes('access_token')) {
        if (!isProfileComplete) {
          navigate('/setup-profile', { replace: true })
        } else {
          navigate('/dashboard', { replace: true })
        }
      }
    }
  }, [user, isProfileComplete, location.pathname, navigate])

  useEffect(() => {
    // Dark mode removed — always use the website's light palette.
    localStorage.removeItem('theme')
    document.documentElement.classList.remove('dark')

    // 1. Settings, Title & Favicon Logo Sync
    const loadSettings = async () => {
      try {
        const { data } = await supabase
          .from('public_settings')
          .select('business_name, logo_url, social_links')
          .eq('id', 1)
          .single()
        
        const themeConfig = data?.social_links?.theme_config
        const themeColor = data?.social_links?.theme_color
        if (themeConfig) applyTheme(themeConfig)
        else if (themeColor) applyTheme(themeColor)
        else applyTheme('Brown')

        if (data) {
          if (data.business_name) {
            document.title = `${data.business_name} â€“ Doorstep Detailing`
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
        console.error('Failed to load settings:', err)
      }
    }

    loadSettings()

    const channel = supabase
      .channel('client-theme-listener')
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
              document.title = `${payload.new.business_name} â€“ Doorstep Detailing`
            }
            const faviconUrl = payload.new.social_links?.favicon_url || payload.new.logo_url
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

    // 2. 0 to 100% Progress simulation
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval)
          setShowSplash(false)
          return 100
        }
        return prev + 10
      })
    }, 15)

    return () => {
      clearInterval(interval)
      supabase.removeChannel(channel)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  if (loading || showSplash) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-5 overflow-hidden font-sans transition-colors duration-300"
        style={{ backgroundColor: 'var(--theme-bg, #FFF8F0)', color: 'var(--theme-text, #3D1E0B)' }}
      >
        <div
          className="absolute top-1/4 left-1/4 h-72 w-72 rounded-full blur-3xl opacity-20 animate-pulse"
          style={{ backgroundColor: 'var(--theme-p, #8C471E)' }}
        />
        <div
          className="absolute bottom-1/4 right-1/4 h-64 w-64 rounded-full blur-3xl opacity-10"
          style={{ backgroundColor: 'var(--theme-accent, #A65D2E)' }}
        />
        <div
          className="relative w-full max-w-sm rounded-3xl border p-8 text-center shadow-2xl animate-fade-in"
          style={{
            backgroundColor: 'var(--theme-card, #FFFFFF)',
            borderColor: 'var(--theme-border, #E6CBB2)',
          }}
        >
          <div className="relative mx-auto h-24 w-24">
            <div
              className="absolute inset-0 rounded-full blur-xl opacity-30 animate-pulse"
              style={{ backgroundColor: 'var(--theme-p, #8C471E)' }}
            />
            <div
              className="absolute inset-1 rounded-full border-4 border-t-transparent animate-spin"
              style={{ borderColor: 'var(--theme-p, #8C471E)', borderTopColor: 'transparent' }}
            />
            <div
              className="absolute inset-0 flex items-center justify-center rounded-2xl shadow-lg"
              style={{ backgroundColor: 'var(--theme-btn, #8C471E)', color: 'var(--theme-btn-text, #FFFFFF)' }}
            >
              <Car className="h-10 w-10" strokeWidth={2.2} />
            </div>
          </div>
          <h1 className="mt-6 font-display text-2xl font-black uppercase tracking-tight">RWash</h1>
          <p
            className="mt-1 text-[9px] font-black uppercase tracking-[0.28em]"
            style={{ color: 'var(--theme-text2, #542E16)' }}
          >
            Detailing Redefined
          </p>
          <div
            className="mt-6 h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #8C471E) 14%, transparent)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{ width: `${progress}%`, backgroundColor: 'var(--theme-p, #8C471E)' }}
            />
          </div>
          <p
            className="mt-4 text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--theme-text2, #542E16)' }}
          >
            Loading your experience… {progress}%
          </p>
        </div>
      </div>
    )
  }

  return (
    <React.Suspense fallback={<FullPageSpinner />}>
    <Routes>
      {/* Public Pages */}
      <Route
        path="/"
        element={
          <PublicLayout>
            <Home />
          </PublicLayout>
        }
      />
      <Route
        path="/services"
        element={
          <PublicLayout>
            <PublicServices />
          </PublicLayout>
        }
      />
      <Route
        path="/book"
        element={
          <PublicLayout>
            <PublicBooking />
          </PublicLayout>
        }
      />
      <Route
        path="/about"
        element={
          <PublicLayout>
            <PublicAbout />
          </PublicLayout>
        }
      />
      <Route
        path="/contact"
        element={
          <PublicLayout>
            <PublicContact />
          </PublicLayout>
        }
      />
      <Route
        path="/privacy"
        element={
          <PublicLayout>
            <PrivacyPolicy />
          </PublicLayout>
        }
      />
      <Route
        path="/policies"
        element={
          <PublicLayout>
            <PrivacyPolicy />
          </PublicLayout>
        }
      />
      <Route
        path="/terms"
        element={
          <PublicLayout>
            <TermsConditions />
          </PublicLayout>
        }
      />

      {/* Customer Auth Gates */}
      <Route
        path="/setup-profile"
        element={
          user ? (
            isProfileComplete ? <Navigate to="/dashboard" replace /> : <ClientSetupProfile />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/login"
        element={
          user ? (
            !isProfileComplete ? <Navigate to="/setup-profile" replace /> : <Navigate to="/dashboard" replace />
          ) : (
            <ClientLogin />
          )
        }
      />
      <Route
        path="/signup"
        element={
          user ? (
            !isProfileComplete ? <Navigate to="/setup-profile" replace /> : <Navigate to="/dashboard" replace />
          ) : (
            <ClientLogin />
          )
        }
      />
      <Route
        path="/reset-password"
        element={<ResetPassword />}
      />

      {/* Customer Protected Dashboard */}
      <Route
        path="/dashboard"
        element={
          <ClientLayout>
            <ClientDashboard />
          </ClientLayout>
        }
      />
      <Route
        path="/dashboard/bookings"
        element={
          <ClientLayout>
            <ClientBookings />
          </ClientLayout>
        }
      />
      <Route
        path="/dashboard/vehicles"
        element={
          <ClientLayout>
            <ClientVehicles />
          </ClientLayout>
        }
      />
      <Route
        path="/dashboard/profile"
        element={
          <ClientLayout>
            <ClientProfile />
          </ClientLayout>
        }
      />
      <Route
        path="/dashboard/packages"
        element={
          <ClientLayout>
            <ClientPackages />
          </ClientLayout>
        }
      />
      <Route
        path="/dashboard/book"
        element={
          <ClientLayout>
            <ClientBookNow />
          </ClientLayout>
        }
      />
      <Route
        path="/dashboard/subscriptions"
        element={
          <ClientLayout>
            <ClientSubscriptions />
          </ClientLayout>
        }
      />

      {/* Catch-all redirect to Home */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </React.Suspense>
  )
}

import { SupportChat } from './components/SupportChat'
import { ScrollToTop } from './components/ScrollToTop'

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <ToastProvider>
        <ClientAuthProvider>
          <AppContent />
          <SupportChat />
          <ToastContainer />
          <CookieConsent />
        </ClientAuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
