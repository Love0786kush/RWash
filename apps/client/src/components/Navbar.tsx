// Public navigation.
//
// Everything opens through Animate UI primitives: the account menu is a
// DropdownMenu, the mobile navigation is a Drawer. The bar is a fixed,
// full-width header: transparent while it sits over the landing hero, then a
// solid themed surface once the page scrolls. Nothing moves the page — only
// the header surface changes, so its controls never jump or overflow.
//
// House rule: text buttons never carry an icon (only a spinner while busy).

import React, { useState, useEffect } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Menu, X, Car, User as UserIcon, ChevronDown, ShoppingCart, Search, Sparkles, Download,
  Home as HomeIcon, MapPin, Phone, Info, Bike, Sofa, Armchair, Crown, Layers, SprayCan, Tag,
  CalendarCheck, ClipboardList,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useClientAuth } from '../context/ClientAuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { reverseGeocode } from '../lib/osm'
import { AuthPopup } from './AuthPopup'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
  DrawerTrigger,
} from './ui/drawer'
import { Button } from './ui/button'
import { SlidingText } from '@animate-ui/react/primitives/texts/sliding'
import { AnimatePresence, motion } from 'motion/react'
import { text } from '../lib/size'

const slugifyCategory = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

const iconForCategory = (name: string): LucideIcon => {
  const n = name.toLowerCase()
  if (n.includes('interior')) return Armchair
  if (n.includes('luxury') || n.includes('premium')) return Crown
  if (n.includes('bike')) return Bike
  if (n.includes('sofa')) return Sofa
  if (n.includes('carpet')) return Layers
  if (n.includes('house') || n.includes('home')) return SprayCan
  return Tag
}

export const Navbar: React.FC = () => {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [isOpen, setIsOpen] = useState(false)
  const [businessName, setBusinessName] = useState('RWash')
  const [tagline, setTagline] = useState('Doorstep Detailing')
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const { user, customer, logout } = useClientAuth()
  const { count: cartCount } = useCart()
  const { showToast } = useToast()
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryLinks, setCategoryLinks] = useState<{ name: string; icon: LucideIcon }[]>([])
  const [locationLabel, setLocationLabel] = useState<string>(() => {
    try {
      return localStorage.getItem('rwash-location-label') || ''
    } catch {
      return ''
    }
  })
  const [locating, setLocating] = useState(false)
  const [activeLogo, setActiveLogo] = useState<string | null>(null)
  const [authOpen, setAuthOpen] = useState(false)

  // Only the landing page has artwork under the header; everywhere else the
  // bar sits on the page ground and must be solid from the first pixel.
  const isHome = pathname === '/landing'
  const overlay = isHome && !scrolled
  const solidHeader = !isHome || scrolled

  const brandColor = overlay ? '#FFFFFF' : 'var(--theme-text, #0F172A)'
  const mutedColor = overlay ? 'rgba(255,255,255,0.78)' : 'var(--theme-text2, #334155)'
  const softShadow = overlay ? '0 1px 16px rgba(0,0,0,0.38)' : 'none'

  // Dark mode removed — always use the website's light palette.
  useEffect(() => {
    localStorage.removeItem('theme')
    document.documentElement.classList.remove('dark')
  }, [])

  // Sticky header state: compact once the page moves, restore at the top.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Blinkit-style location: tap par current location detect (OSM reverse geocode).
  const detectLocation = async () => {
    if (!navigator.geolocation) {
      showToast('Location is not supported on this device', 'warning')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const geo = await reverseGeocode(pos.coords.latitude, pos.coords.longitude)
          const label = geo?.label || 'Location detected'
          setLocationLabel(label)
          try {
            localStorage.setItem('rwash-location-label', label)
            localStorage.setItem(
              'rwash-location-coords',
              JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            )
          } catch { /* private mode */ }
          showToast('Location detected', 'success')
        } catch {
          showToast('Could not find your address. Please try again.', 'warning')
        } finally {
          setLocating(false)
        }
      },
      () => {
        setLocating(false)
        showToast('Location permission denied — please allow it in browser settings.', 'warning')
      },
      { timeout: 10000, maximumAge: 300000 },
    )
  }

  // Auto-fetch on first load — saved label hai to skip, warna location lo.
  useEffect(() => {
    if (locationLabel) return
    void detectLocation()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Admin > Logos se jo logo Live hai wahi header me dikhta hai (festive
  // active hai to festive, warna default). Admin badlega to realtime yahan
  // bhi badal jayega — koi auto-rotation nahi.
  useEffect(() => {
    let active = true
    const loadActiveLogo = async () => {
      const { data } = await (supabase as any)
        .from('logos')
        .select('image_url, kind, updated_at')
        .eq('is_active', true)
        .neq('kind', 'gold')
        .order('updated_at', { ascending: false })
      if (!active) return
      const rows = (data as any[]) || []
      setActiveLogo(rows[0]?.image_url || null)
    }
    loadActiveLogo()
    const channel = supabase
      .channel('navbar-logos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logos' }, loadActiveLogo)
      .subscribe()
    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [])

  const currentLogo = activeLogo || logoUrl

  // /login aur /signup deep links home par auth popup kholte hain.
  useEffect(() => {
    const open = () => setAuthOpen(true)
    window.addEventListener('rwash:open-auth', open)
    return () => window.removeEventListener('rwash:open-auth', open)
  }, [])

  useEffect(() => {
    // Fetch settings for branding
    const fetchSettings = async () => {
      try {
        const { data, error } = await supabase
          .from('public_settings')
          .select('business_name, logo_url, social_links')
          .eq('id', 1)
          .single()

        if (data && !error) {
          if (data.business_name) setBusinessName(data.business_name)
          if (data.logo_url) setLogoUrl(data.logo_url)
          if (data.logo_url) {
            const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
            if (existing) {
              existing.href = data.logo_url
              existing.type = 'image/png'
            } else {
              const linkEl = document.createElement('link')
              linkEl.rel = 'icon'
              linkEl.type = 'image/png'
              linkEl.href = data.logo_url
              document.head.appendChild(linkEl)
            }
          }
          if (data.social_links?.tagline) setTagline(data.social_links.tagline)
        }

        const { data: cats } = await supabase
          .from('service_categories')
          .select('name')
          .order('name')
          .limit(8)
        if (cats) {
          setCategoryLinks(cats.map((c: any) => ({ name: String(c.name), icon: iconForCategory(String(c.name)) })))
        }
      } catch (err) {
        console.error('Navbar load error:', err)
      }
    }

    fetchSettings()

    // Realtime brand updates
    const channel = supabase
      .channel('navbar-realtime')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'settings' }, (payload: any) => {
        if (payload.new) {
          if (payload.new.business_name) setBusinessName(payload.new.business_name)
          if (payload.new.logo_url !== undefined) setLogoUrl(payload.new.logo_url)
          if (payload.new.social_links?.tagline) setTagline(payload.new.social_links.tagline)
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const navLinks = [
    { name: 'Home', path: '/' },
    { name: 'Services', path: '/#all-services' },
    { name: 'About Us', path: '/about' },
    { name: 'Contact', path: '/contact' },
    { name: 'Book Now', path: '/book' },
  ]

  const activeCategory = new URLSearchParams(search).get('category') || ''
  const subLinks: { name: string; path: string; icon: LucideIcon; active: boolean }[] = [
    { name: 'Home', path: '/', icon: HomeIcon, active: pathname === '/' },
    { name: 'Services', path: '/#all-services', icon: Sparkles, active: pathname === '/services' && !activeCategory },
    ...categoryLinks.map((c) => ({
      name: c.name,
      path: `/#category-${slugifyCategory(c.name)}`,
      icon: c.icon,
      active: pathname === '/services' && activeCategory === c.name,
    })),
    { name: 'Near By', path: '/book', icon: MapPin, active: pathname === '/book' },
    { name: 'About Us', path: '/about', icon: Info, active: pathname === '/about' },
    { name: 'Contact', path: '/contact', icon: Phone, active: pathname === '/contact' },
  ]

  const bottomLinks: { name: string; path: string; icon: LucideIcon; active: boolean; center?: boolean }[] = [
    { name: 'Home', path: '/', icon: HomeIcon, active: pathname === '/' },
    { name: 'Services', path: '/services', icon: Sparkles, active: pathname === '/services' },
    { name: 'Book', path: '/book', icon: CalendarCheck, active: pathname === '/book', center: true },
    { name: 'Bookings', path: '/dashboard/bookings', icon: ClipboardList, active: pathname.startsWith('/dashboard/bookings') },
    { name: 'Account', path: user ? '/dashboard' : '/login', icon: UserIcon, active: pathname.startsWith('/dashboard') || pathname === '/login' },
  ]

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim()
    navigate(q ? `/services?q=${encodeURIComponent(q)}` : '/services')
  }

  return (
    <>
    <header
      data-site-header
      className="fixed inset-x-0 top-0 z-50 flex flex-col border-b font-sans transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-out motion-reduce:transition-none"
      style={{
        backgroundColor: solidHeader
          ? 'color-mix(in srgb, var(--theme-card, #FFFFFF) 88%, transparent)'
          : 'transparent',
        borderColor: solidHeader ? 'var(--theme-border, #E2E8F0)' : 'transparent',
        backdropFilter: solidHeader ? 'blur(20px) saturate(150%)' : 'none',
        WebkitBackdropFilter: solidHeader ? 'blur(20px) saturate(150%)' : 'none',
        boxShadow: solidHeader ? '0 14px 30px -22px rgba(15, 23, 42, 0.45)' : 'none',
      }}
    >
      <div className="flex h-16 w-full shrink-0 items-center gap-3 px-4 sm:px-6 md:gap-4 md:px-8">
        {/* Brand / Logo */}
        <Link to="/" className="group flex min-w-0 max-w-56 items-center gap-3 sm:max-w-64">
          {currentLogo ? (
            <span className="relative block h-10 w-10 shrink-0">
              <AnimatePresence mode="wait" initial={false}>
                <motion.img
                  key={currentLogo}
                  src={currentLogo}
                  alt="RWash Logo"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                  className="absolute inset-0 h-full w-full rounded-full border bg-white object-cover shadow-sm"
                  style={{ borderColor: overlay ? 'rgba(255,255,255,0.35)' : 'var(--theme-border, #E2E8F0)' }}
                />
              </AnimatePresence>
            </span>
          ) : (
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm transition-transform duration-300 group-hover:-rotate-6"
              style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
            >
              <Car className="h-5 w-5" />
            </span>
          )}
          <span className="flex min-w-0 flex-col justify-center">
            <span
              id="rwash-brand-target"
              className={`font-display block w-fit max-w-full truncate self-start text-base font-black leading-none tracking-tight transition-colors duration-300 sm:text-[1.05rem] [html[data-splash=on]_&]:opacity-0 ${overlay ? 'on-image' : ''}`}
              style={{ color: brandColor, textShadow: softShadow }}
            >
              {businessName || 'RWash'}
            </span>
            <span
              className={`mt-0.5 hidden truncate font-bold uppercase tracking-[0.18em] transition-colors duration-300 sm:block ${text.micro} ${overlay ? 'on-image-muted' : ''}`}
              style={{ color: mutedColor, textShadow: softShadow }}
            >
              {tagline || 'Doorstep Detailing'}
            </span>
          </span>
        </Link>

        {/* Location — Blinkit-style doorstep picker (left of search) */}
        <button
          type="button"
          onClick={() => void detectLocation()}
          disabled={locating}
          className="group flex min-w-0 shrink-0 items-center gap-1.5 text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] disabled:opacity-60"
          aria-label="Detect my location"
        >
          <MapPin
            className="h-5 w-5 shrink-0"
            style={{ color: overlay ? '#FFFFFF' : 'var(--theme-btn, #1E293B)' }}
            aria-hidden="true"
          />
          <span className="flex min-w-0 flex-col justify-center">
            <span
              className="hidden items-center gap-0.5 text-xs font-black md:flex"
              style={{ color: brandColor, textShadow: softShadow }}
            >
              Wash at your doorstep
              <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </span>
            <span
              className="hidden max-w-[104px] truncate text-[10px] font-semibold min-[480px]:block md:max-w-[190px] md:text-[11px]"
              style={{ color: mutedColor, textShadow: softShadow }}
            >
              {locating ? 'Detecting…' : locationLabel || 'Select your car location'}
            </span>
          </span>
        </button>

        {/* Search — FURRMAA-style pill (desktop) */}
        <form onSubmit={submitSearch} role="search" className="mx-1 hidden max-w-xl min-w-0 flex-1 md:flex">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: mutedColor }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search car wash, interior cleaning, bike wash & more..."
              aria-label="Search services"
              className="h-11 w-full rounded-full border pl-11 pr-4 text-sm font-semibold outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
              style={{
                backgroundColor: overlay ? 'rgba(255,255,255,0.14)' : 'var(--theme-bg, #F8FAFC)',
                borderColor: overlay ? 'rgba(255,255,255,0.35)' : 'var(--theme-border, #E2E8F0)',
                color: brandColor,
                backdropFilter: overlay ? 'blur(14px)' : 'none',
              }}
            />
          </div>
        </form>

        {/* Mobile search shortcut */}
        <Link
          to="/services"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] md:hidden"
          style={{
            backgroundColor: overlay ? 'rgba(255,255,255,0.14)' : 'var(--theme-bg, #F8FAFC)',
            borderColor: overlay ? 'rgba(255,255,255,0.35)' : 'var(--theme-border, #E2E8F0)',
            color: overlay ? '#FFFFFF' : 'var(--theme-text, #0F172A)',
          }}
          aria-label="Search services"
        >
          <Search className="h-4.5 w-4.5" aria-hidden="true" />
        </Link>

        {/* Cart — Blinkit-style header button with live item count */}
        <Link
          to="/checkout"
          className="relative order-3 flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-3.5 transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
          style={{
            backgroundColor: overlay ? 'rgba(255,255,255,0.14)' : 'var(--theme-bg, #F8FAFC)',
            borderColor: overlay ? 'rgba(255,255,255,0.35)' : 'var(--theme-border, #E2E8F0)',
            color: overlay ? '#FFFFFF' : 'var(--theme-text, #0F172A)',
            backdropFilter: overlay ? 'blur(14px)' : 'none',
          }}
          aria-label={`Cart, ${cartCount} items`}
        >
          <ShoppingCart className="h-4.5 w-4.5" aria-hidden="true" />
          <span className="hidden text-xs font-black sm:inline">My Cart ({cartCount})</span>
          {cartCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--theme-btn,#1E293B)] px-1 text-[10px] font-black tabular-nums text-[var(--theme-btn-text,#fff)] sm:hidden">
              {cartCount}
            </span>
          )}
        </Link>

        {/* Offers — FURRMAA-style pill with discount badge */}
        <Link
          to="/services"
          className="order-1 hidden h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 transition-colors duration-300 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] xl:inline-flex"
          style={{
            backgroundColor: overlay ? 'rgba(255,255,255,0.14)' : 'var(--theme-bg, #F8FAFC)',
            borderColor: overlay ? 'rgba(255,255,255,0.35)' : 'var(--theme-border, #E2E8F0)',
            color: overlay ? '#FFFFFF' : 'var(--theme-text, #0F172A)',
            backdropFilter: overlay ? 'blur(14px)' : 'none',
          }}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span className="text-xs font-black">Offers</span>
          <span className="rounded-full bg-lime-500 px-2 py-0.5 text-[10px] font-black text-white">20% OFF</span>
        </Link>

        {/* Download App */}
        <button
          type="button"
          onClick={() => showToast('Android app coming soon — book from the website for now', 'info')}
          className="order-4 hidden h-10 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-black transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] lg:inline-flex"
          style={{
            backgroundColor: 'var(--theme-btn, #1E293B)',
            color: 'var(--theme-btn-text, #FFFFFF)',
          }}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download App
        </button>

        {/* Account menu — Animate UI DropdownMenu */}
        <div className="order-2 hidden shrink-0 items-center gap-3 lg:flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className={`group flex items-center gap-2 rounded-full border p-1.5 transition-all duration-300 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] group-hover:pr-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] ${overlay ? 'on-image' : ''}`}
                style={{
                  backgroundColor: overlay ? 'rgba(255,255,255,0.14)' : 'var(--theme-bg, #F8FAFC)',
                  borderColor: overlay ? 'rgba(255,255,255,0.35)' : 'var(--theme-border, #E2E8F0)',
                  color: overlay ? '#FFFFFF' : 'var(--theme-text, #0F172A)',
                  backdropFilter: overlay ? 'blur(14px)' : 'none',
                }}
                aria-label={user ? 'Open account menu' : 'Open sign in menu'}
              >
                <span
                  className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full font-display text-xs font-bold text-white"
                  style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
                >
                  {user ? (
                    customer?.avatar_url ? (
                      <img src={customer.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      customer?.name?.substring(0, 2).toUpperCase() || 'U'
                    )
                  ) : (
                    <UserIcon className="h-4 w-4 text-white" />
                  )}
                </span>
                <span className="flex max-w-0 items-center gap-1 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-hover:max-w-36 group-hover:opacity-100">
                  <span className="font-display text-xs font-bold">
                    {user ? customer?.name || 'My Account' : 'Login/Register'}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                </span>
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent>
              {user ? (
                <>
                  <DropdownMenuLabel>Logged in as</DropdownMenuLabel>
                  <p
                    className="max-w-[220px] truncate px-3 pb-2 font-display text-xs font-bold"
                    style={{ color: 'var(--theme-text, #0F172A)' }}
                  >
                    {user.email}
                  </p>
                  <DropdownMenuSeparator className="my-1 h-px bg-[var(--theme-border,#E2E8F0)]" />

                  <DropdownMenuItem asChild>
                    <Link to="/dashboard">My Dashboard</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/book">Book Appointment</Link>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator className="my-1 h-px bg-[var(--theme-border,#E2E8F0)]" />
                  <DropdownMenuItem
                    onSelect={async () => {
                      await logout()
                      navigate('/')
                    }}
                    className="text-rose-600 focus:bg-rose-500/10 focus:text-rose-600"
                  >
                    Sign Out
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem onSelect={() => setAuthOpen(true)}>Login</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setAuthOpen(true)}>Sign Up</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Mobile menu — Animate UI Drawer (slides in from the side) */}
        <Drawer direction="left" open={isOpen} onOpenChange={setIsOpen}>
          <DrawerTrigger asChild>
            <button
              className="order-5 flex h-10 w-10 items-center justify-center rounded-full text-white shadow-sm transition-transform duration-200 active:scale-95 lg:hidden"
              style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
              aria-label="Open navigation"
            >
              {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </DrawerTrigger>

          <DrawerPortal>
            <DrawerOverlay />
            <DrawerContent className="inset-y-0 left-0 w-[86vw] max-w-sm overflow-y-auto rounded-none border-l-0 border-t-0 border-b-0 px-6 pb-8 pt-6">
              <DrawerTitle className="sr-only">Navigation</DrawerTitle>

              <div className="mb-6 flex items-start justify-between gap-4">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-display truncate text-sm font-bold uppercase tracking-[0.14em]">
                    {businessName || 'RWash'}
                  </span>
                  <span
                    className={`truncate font-bold uppercase tracking-[0.18em] ${text.micro}`}
                    style={{ color: 'var(--theme-text2, #475569)' }}
                  >
                    {tagline || 'Doorstep Detailing'}
                  </span>
                </span>
                <DrawerClose asChild>
                  <button
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
                    style={{
                      borderColor: 'var(--theme-border, #E2E8F0)',
                      color: 'var(--theme-text, #0F172A)',
                    }}
                    aria-label="Close navigation"
                  >
                    <X className="h-4.5 w-4.5" />
                  </button>
                </DrawerClose>
              </div>

              <nav className="flex flex-col" aria-label="Mobile">
                {navLinks.map((link) => (
                  <NavLink
                    key={link.name}
                    to={link.path}
                    onClick={() => setIsOpen(false)}
                    className={({ isActive }) =>
                      `border-b py-4 font-display text-sm font-bold uppercase tracking-[0.12em] transition-colors duration-200 ${
                        isActive ? '' : ''
                      }`
                    }
                    style={({ isActive }: any) => ({
                      color: isActive ? 'var(--theme-btn, #1E293B)' : 'var(--theme-text, #0F172A)',
                      borderColor: 'var(--theme-border, #E2E8F0)',
                    })}
                  >
                    <SlidingText text={link.name} direction="up" />
                  </NavLink>
                ))}
              </nav>

              <div
                className="mt-6 flex flex-col gap-3 border-t pt-6"
                style={{ borderColor: 'var(--theme-border, #E2E8F0)' }}
              >
                {user ? (
                  <>
                    {/* Auth state — built from Animate UI surfaces */}
                    <div
                      className="flex items-center gap-3 rounded-2xl border px-3.5 py-3"
                      style={{
                        borderColor: 'var(--theme-border, #E2E8F0)',
                        backgroundColor: 'color-mix(in srgb, var(--theme-p, #1E293B) 6%, transparent)',
                      }}
                    >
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
                        <span className="block truncate font-display text-xs font-black">
                          {customer?.name || 'Customer Account'}
                        </span>
                        <span
                          className="block truncate text-[11px] font-semibold"
                          style={{ color: 'var(--theme-text2, #475569)' }}
                        >
                          {user.email}
                        </span>
                      </span>
                    </div>

                    <Button asChild variant="primary" size="md" className="w-full rounded-full">
                      <Link to="/dashboard" onClick={() => setIsOpen(false)}>
                        My Dashboard
                      </Link>
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      className="w-full rounded-full text-rose-600"
                      onClick={async () => {
                        setIsOpen(false)
                        await logout()
                        navigate('/')
                      }}
                    >
                      Sign Out
                    </Button>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      variant="outline"
                      size="md"
                      className="w-full rounded-full"
                      onClick={() => {
                        setIsOpen(false)
                        setAuthOpen(true)
                      }}
                    >
                      Login
                    </Button>
                    <Button
                      variant="primary"
                      size="md"
                      className="w-full rounded-full"
                      onClick={() => {
                        setIsOpen(false)
                        setAuthOpen(true)
                      }}
                    >
                      Sign Up
                    </Button>
                  </div>
                )}
              </div>
            </DrawerContent>
          </DrawerPortal>
        </Drawer>
      </div>

      {/* Category row — FURRMAA-style icon links, horizontally scrollable */}
      <nav
        aria-label="Categories"
        className="border-t transition-colors duration-300"
        style={{ borderColor: solidHeader ? 'var(--theme-border, #E2E8F0)' : 'transparent' }}
      >
        <div className="flex h-11 items-center gap-1 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 md:px-8">
          {subLinks.map((link) => {
            const Icon = link.icon
            return (
              <NavLink
                key={link.name + link.path}
                to={link.path}
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
                style={{
                  color: link.active
                    ? overlay
                      ? '#FFFFFF'
                      : 'var(--theme-btn, #1E293B)'
                    : overlay
                      ? 'rgba(255,255,255,0.85)'
                      : 'var(--theme-text2, #334155)',
                  fontWeight: link.active ? 700 : 500,
                  textShadow: softShadow,
                }}
              >
                <motion.span
                  className="flex shrink-0"
                  whileHover={{ scale: 1.18, rotate: -5 }}
                  whileTap={{ scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </motion.span>
                {link.name}
              </NavLink>
            )
          })}
        </div>
      </nav>
    </header>

      {/* Mobile bottom nav — Blinkit app style */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t md:hidden"
        style={{
          backgroundColor: 'var(--theme-card, #FFFFFF)',
          borderColor: 'var(--theme-border, #E2E8F0)',
        }}
      >
        <div className="grid grid-cols-5 px-2">
          {bottomLinks.map((link) => {
            const Icon = link.icon
            if (link.center) {
              return (
                <div key={link.name} className="flex items-start justify-center">
                  <NavLink
                    to={link.path}
                    aria-label={link.name}
                    className="flex h-12 w-12 -translate-y-4 flex-col items-center justify-center rounded-full shadow-lg ring-4 ring-white transition-transform active:scale-95"
                    style={{
                      backgroundColor: 'var(--theme-btn, #1E293B)',
                      color: 'var(--theme-btn-text, #FFFFFF)',
                    }}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </NavLink>
                </div>
              )
            }
            return (
              <NavLink
                key={link.name + link.path}
                to={link.path}
                className="flex flex-col items-center gap-0.5 py-2 text-[10px] transition-colors"
                style={{
                  color: link.active ? 'var(--theme-btn, #1E293B)' : 'var(--theme-text2, #334155)',
                  fontWeight: link.active ? 900 : 700,
                }}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {link.name}
              </NavLink>
            )
          })}
        </div>
      </nav>
      <AuthPopup open={authOpen} onOpenChange={setAuthOpen} />
    </>
  )
}
