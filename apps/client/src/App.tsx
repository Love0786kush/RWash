import React, { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { AnimatePresence } from 'motion/react'
import { ClientAuthProvider, useClientAuth } from './context/ClientAuthContext'
import { CartProvider } from './context/CartContext'
import { ToastProvider } from './context/ToastContext'
import { ToastContainer } from './components/Toast'
import { ClientSidebar } from './components/ClientSidebar'
import { ClientHeader } from './components/ClientHeader'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { FullPageSpinner } from './components/Spinner'
import { CookieConsent } from './components/CookieConsent'

// Main home screen (Blinkit-style) and the classic landing page stay eager
// for the fastest first paint. `/` is the storefront home; `/landing` keeps
// the original hero landing page exactly as it was.
import { Home } from './pages/Home'
import { BlinkitHome } from './pages/BlinkitHome'

// Every other route is lazy-loaded so the entry bundle stays small.
const ServiceDetail = React.lazy(() => import('./pages/ServiceDetail').then((m) => ({ default: m.ServiceDetail })))
const Checkout = React.lazy(() => import('./pages/Checkout').then((m) => ({ default: m.Checkout })))
const PaymentStatus = React.lazy(() => import('./pages/PaymentStatus').then((m) => ({ default: m.PaymentStatus })))
const PublicBooking = React.lazy(() => import('./pages/PublicBooking').then((m) => ({ default: m.PublicBooking })))
const PublicAbout = React.lazy(() => import('./pages/PublicAbout').then((m) => ({ default: m.PublicAbout })))
const PublicContact = React.lazy(() => import('./pages/PublicContact').then((m) => ({ default: m.PublicContact })))
const PrivacyPolicy = React.lazy(() => import('./pages/PrivacyPolicy').then((m) => ({ default: m.PrivacyPolicy })))
const TermsConditions = React.lazy(() => import('./pages/TermsConditions').then((m) => ({ default: m.TermsConditions })))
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
  // The floating navbar is `fixed`, so the page content needs a top offset to
  // clear it. On the landing page the hero manages that offset itself, so we
  // drop the padding there — otherwise the banner floats away from the header.
  const { pathname } = useLocation()
  const isHome = pathname === '/' || pathname === '/landing'

  return (
    <div className="flex flex-col min-h-screen bg-[#F8FAFC] dark:bg-[#0B0F19] text-[#0F172A] dark:text-[#F8FAFC] font-sans transition-colors duration-300">
      <Navbar />
      <main
        className={`flex-grow bg-[#F8FAFC] dark:bg-[#0B0F19] ${
          isHome ? '' : 'py-8 pt-28'
        }`}
      >
        {children}
      </main>
      <Footer />
    </div>
  )
}

const ClientLayout: React.FC<LayoutProps> = ({ children }) => {
  const { user, customer, isProfileComplete, logout, loading, profileError, refreshProfile } = useClientAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const handleRetryProfile = async () => {
    setRetrying(true)
    try {
      await refreshProfile()
    } finally {
      setRetrying(false)
    }
  }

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
      <div className="flex flex-col items-center justify-center min-h-screen bg-amber-50 dark:bg-[#0B0F19] p-6 text-center font-sans">
        <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-3xl flex items-center justify-center border border-rose-100 shadow-sm mx-auto mb-4">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-white">Account Suspended</h1>
        <p className="text-xs text-slate-500 max-w-sm mt-2">
          Your client portal access has been suspended by the administrator. Please reach out to customer support to resolve this issue.
        </p>
        <button
          onClick={() => logout()}
          className="mt-6 px-6 py-3 bg-[#1E293B] hover:bg-[#151D2C] text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-dvh bg-[#F8FAFC] dark:bg-[#0B0F19] text-[#0F172A] dark:text-[#F8FAFC] overflow-hidden font-sans transition-colors duration-300">
      <ClientSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex flex-col flex-1 overflow-hidden">
        <ClientHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto px-6 py-6 bg-[#F8FAFC] dark:bg-[#0B0F19]">
          <div className="max-w-5xl mx-auto">
            {profileError && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-between gap-3">
                <span className="font-medium">{profileError}</span>
                <button
                  type="button"
                  onClick={handleRetryProfile}
                  disabled={retrying}
                  aria-busy={retrying}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {retrying ? (
                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
                  ) : (
                    'Retry'
                  )}
                </button>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}

import { supabase } from './lib/supabase'
import { applyTheme } from './utils/themeHelper'

// /login and /signup no longer render a page: logged-in users go to their
// destination, guests land on home with the auth popup opened (Flipkart style).
const AuthRouteGate: React.FC = () => {
  const navigate = useNavigate()
  const { user, isProfileComplete } = useClientAuth()
  useEffect(() => {
    if (user && sessionStorage.getItem('signup_flow_active') !== '1') {
      navigate(!isProfileComplete ? '/setup-profile' : '/dashboard', { replace: true })
      return
    }
    window.dispatchEvent(new Event('rwash:open-auth'))
    navigate('/', { replace: true })
  }, [user, isProfileComplete, navigate])
  return null
}

const AppContent: React.FC = () => {
  const { user, isProfileComplete, loading } = useClientAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showSplash, setShowSplash] = useState(true)
  const [splashLanded, setSplashLanded] = useState(false)
  const [brandName, setBrandName] = useState(() => localStorage.getItem('rwash_brand_name') || 'RWash')

  useEffect(() => {
    // Keep the real header brand hidden until the splash wordmark lands right
    // on top of it, then reveal it underneath for a seamless handoff.
    document.documentElement.dataset.splash = showSplash && !splashLanded ? 'on' : 'off'
    return () => { document.documentElement.dataset.splash = 'off' }
  }, [showSplash, splashLanded])

  // Auto-redirect authenticated user based on database verification.
  // Skipped while the multi-step signup flow is mid-password (session is
  // created at the email-OTP step — see ClientLogin).
  useEffect(() => {
    if (user) {
      const signupFlowActive = sessionStorage.getItem('signup_flow_active') === '1'
      if (signupFlowActive) return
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
            document.title = `${data.business_name} – Doorstep Detailing`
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
              document.title = `${payload.new.business_name} – Doorstep Detailing`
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

      // 2. Splash intro (animate-ui style) then zoom into header.
    // showSplash is cleared by the splash component when ready.
    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return (
    <React.Suspense fallback={<FullPageSpinner brandName={brandName} />}>
      <AnimatePresence>
        {showSplash && (
          <FullPageSpinner
            key="splash"
            brandName={brandName}
            splash
            onLand={() => setSplashLanded(true)}
            onDone={() => setShowSplash(false)}
          />
        )}
      </AnimatePresence>
    <Routes>
      {/* Public Pages */}
      <Route
        path="/"
        element={
          <PublicLayout>
            <BlinkitHome />
          </PublicLayout>
        }
      />
      <Route
        path="/landing"
        element={
          <PublicLayout>
            <Home />
          </PublicLayout>
        }
      />
      <Route
        path="/services"
        element={<Navigate to="/" replace />}
      />
      <Route
        path="/services/:id"
        element={
          <PublicLayout>
            <ServiceDetail />
          </PublicLayout>
        }
      />
      <Route
        path="/checkout"
        element={
          <PublicLayout>
            <Checkout />
          </PublicLayout>
        }
      />
      <Route
        path="/payment/status"
        element={
          <PublicLayout>
            <PaymentStatus />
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
        element={<AuthRouteGate />}
      />
      <Route
        path="/signup"
        element={<AuthRouteGate />}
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

import { ScrollToTop } from './components/ScrollToTop'

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <ToastProvider>
        <ClientAuthProvider>
          <CartProvider>
            <AppContent />
            <ToastContainer />
            <CookieConsent />
          </CartProvider>
        </ClientAuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
