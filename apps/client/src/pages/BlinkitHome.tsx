// Main home screen — RWash customer app (Blinkit-style storefront).
//
// Structure:
//   1. Sub-header — auto-detect location + search pill + Book Now
//   2. Banner rail — center card 90% with 5% peeks, infinite auto-scroll
//   3. Categories — circle tiles, one tap into the catalogue filter
//   4. Offer tiles — live category promo cards
//   5. Subscription promo — a random active plan highlight
//   6. Bestsellers — Animate UI Tabs filter + dense product grid with ADD pill
//   7. Per-category product rails
//
// Motion comes from Animate UI primitives (tabs, sliding text, tooltip) and
// the shared reveal helpers; nothing decorative animates twice.

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import {
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Search,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { BookingForm } from '../components/BookingForm'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'
import { Spinner } from '../components/Spinner'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { SlidingText } from '@animate-ui/react/primitives/texts/sliding'
import { Card } from '../components/ui/card'
import { Skeleton } from '../components/ui/badge'
import { heading, section, text } from '../lib/size'
import { formatServicePrice, getServicePricing } from '../lib/servicePrice'
import { AddToCartButton } from '../components/AddToCartButton'
import { AppDownloadSection } from '../components/AppDownloadSection'
import { AdPopup, AdHomeImages, AdServiceCard } from '../components/Ads'

interface Banner {
  id: string;
  image_url: string;
  title: string | null;
  coupon_code: string | null;
  redirect_url: string | null;
}

// Banner links are admin-editable, so never hand a raw value to window.open.
// Internal paths are routed; external links must be https and on an allowlisted host.
const BANNER_EXTERNAL_HOSTS = new Set([
  'rwash.com', 'www.rwash.com', 'rwash.in', 'www.rwash.in',
  'instagram.com', 'www.instagram.com', 'facebook.com', 'www.facebook.com',
  'youtube.com', 'www.youtube.com', 'wa.me', 'api.whatsapp.com',
  'twitter.com', 'x.com', 'maps.google.com', 'goo.gl',
])

function resolveBannerLink(raw: string | null): { href: string; external: boolean } | null {
  if (!raw) return null
  const value = raw.trim()
  if (!value) return null
  if (value.startsWith('/') && !value.startsWith('//')) return { href: value, external: false }
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return null
    if (!BANNER_EXTERNAL_HOSTS.has(url.hostname.toLowerCase())) return null
    return { href: url.toString(), external: true }
  } catch {
    return null
  }
}

interface Service {
  id: string;
  name: string;
  price: number;
  offer_price?: number | null;
  discount_percent?: number | null;
  description: string | null;
  category: string | null;
  duration?: number | null;
  image_url: string | null;
  gallery_images?: string[] | null;
  features?: string | null;
}

interface HomeCategory {
  name: string;
  image_url: string | null;
}

interface FeaturedPlan {
  name: string;
  price: number;
  billing_cycle?: string | null;
  features: string[];
}

// ── Hero slide ──────────────────────────────────────────────────────────────
// The banner artwork carries its own copy, so the slide stays a pure image.
// It is still a live surface: an admin-set redirect wins, otherwise a tap
// opens the booking flow (the behaviour the old banner had).
const HeroBannerImage: React.FC<{
  banner: Banner | null
  onActivate: () => void
  shouldIgnoreClick: () => boolean
}> = ({ banner, onActivate, shouldIgnoreClick }) => {
  const link = resolveBannerLink(banner?.redirect_url ?? null)

  const image = (
    <img
      src={banner?.image_url || FALLBACK_HERO}
      alt={banner?.title || 'RWash detailing at your doorstep'}
      className="h-full w-full object-cover object-center"
      onError={(e) => {
        const img = e.target as HTMLImageElement
        if (!img.dataset.failed) {
          img.dataset.failed = 'true'
          img.src = FALLBACK_HERO
        }
      }}
    />
  )

  const handleClick = (e: React.MouseEvent) => {
    if (shouldIgnoreClick()) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  if (link?.external) {
    return (
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleClick}
        className="block h-full w-full cursor-pointer"
      >
        {image}
      </a>
    )
  }

  if (link) {
    return (
      <Link to={link.href} onClick={handleClick} className="block h-full w-full cursor-pointer">
        {image}
      </Link>
    )
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (shouldIgnoreClick()) return
        onActivate()
      }}
      className="block h-full w-full cursor-pointer"
    >
      {image}
    </button>
  )
}

const FALLBACK_HERO =
  'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=2000&q=80'

const slugifyCategory = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

const FALLBACK_SERVICE_IMAGE =
  'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=800&q=80'


export const BlinkitHome: React.FC = () => {
  const navigate = useNavigate()
  const { hash } = useLocation()
  const { showToast } = useToast()
  const [banners, setBanners] = useState<Banner[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [categories, setCategories] = useState<HomeCategory[]>([])
  const [featuredPlan, setFeaturedPlan] = useState<FeaturedPlan | null>(null)
  const [loading, setLoading] = useState(true)
  const [bannerPos, setBannerPos] = useState(0)
  const [bannerNoAnim, setBannerNoAnim] = useState(false)
  const [bannerPaused, setBannerPaused] = useState(false)
  const reduceMotion = useReducedMotion()

  const swipeStart = useRef<number | null>(null)
  // Header category links home par hi smooth-scroll karte hain (#category-…).
  useEffect(() => {
    if (!hash) return
    const id = hash.slice(1)
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
    }, 450)
    return () => clearTimeout(t)
  }, [hash, loading])
  const swipeMoved = useRef(false)

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false)
  const [modalServiceId, setModalServiceId] = useState('')

  const fetchHomeContent = useCallback(async () => {
    try {
      const [bannersRes, servicesRes, categoriesRes, plansRes] = await Promise.all([
        supabase.from('banners').select('*').eq('is_visible', true).order('created_at', { ascending: false }),
        supabase.from('services').select('*').order('created_at', { ascending: false }).limit(8),
        supabase.from('service_categories').select('name, image_url').order('name'),
        supabase.from('subscription_plans').select('*').eq('is_active', true).order('created_at', { ascending: false }),
      ])

      setBanners((bannersRes.data as Banner[]) || [])
      setServices((servicesRes.data as Service[]) || [])
      setCategories((categoriesRes.data as HomeCategory[]) || [])

      const plans = ((plansRes.data as any[]) || []).map((item: any) => ({
        name: item.name,
        price: Number(item.price) || 0,
        billing_cycle: item.billing_cycle || null,
        features: Array.isArray(item.features)
          ? item.features
          : typeof item.features === 'string'
            ? (() => { try { const p = JSON.parse(item.features); return Array.isArray(p) ? p : [] } catch { return [] } })()
            : [],
      })) as FeaturedPlan[]
      setFeaturedPlan(plans.length ? plans[Math.floor(Math.random() * plans.length)] : null)
    } catch (err) {
      console.error('Home content load error:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchHomeContent()

    const channel = supabase
      .channel('home-content-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'services' }, () => {
        fetchHomeContent()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'banners' }, () => {
        fetchHomeContent()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [fetchHomeContent])

  // Banner rail: center card takes 90% width with 5% peeks on both sides —
  // infinite loop via a tripled track that silently resets at the ends.
  useEffect(() => {
    if (banners.length > 0) setBannerPos(banners.length)
  }, [banners.length])

  useEffect(() => {
    if (bannerPos >= banners.length * 2 && banners.length > 0) {
      setBannerNoAnim(true)
      setBannerPos(bannerPos - banners.length)
      requestAnimationFrame(() => requestAnimationFrame(() => setBannerNoAnim(false)))
    } else if (bannerPos < 0 && banners.length > 0) {
      setBannerNoAnim(true)
      setBannerPos(bannerPos + banners.length)
      requestAnimationFrame(() => requestAnimationFrame(() => setBannerNoAnim(false)))
    }
  }, [bannerPos, banners.length])

  useEffect(() => {
    if (banners.length <= 1 || reduceMotion || bannerPaused) return
    const timer = setInterval(() => {
      if (!document.hidden) setBannerPos((prev) => prev + 1)
    }, 3200)
    return () => clearInterval(timer)
  }, [banners.length, reduceMotion, bannerPaused])

  const heroBanners = banners.length > 0 ? banners : null

  // Random section: har load par shuffled services (ek baar memoised).
  const randomServices = useMemo(
    () => [...services].sort(() => Math.random() - 0.5),
    [services],
  )

  const openBooking = (serviceId = '') => {
    setModalServiceId(serviceId)
    setIsBookingModalOpen(true)
  }

  // Category circles fall back to the categories present on live services
  // until the category table answers.
  const homeCategories: HomeCategory[] =
    categories.length > 0
      ? categories
      : [...new Set(services.map((s) => s.category).filter(Boolean) as string[])].map((name) => ({
          name,
          image_url: null,
        }))

  return (
    <div className="relative overflow-x-hidden pb-24" style={{ backgroundColor: '#FFFBF3' }}>

      {/* ── 2. BANNER CAROUSEL — pure artwork, sideways slide + swipe.
             Dots stay removed; arrows only from sm up. ─────────────────── */}
      <section className="w-full pt-[118px] sm:pt-[124px]">
        <div
          className="relative aspect-[16/6] w-full overflow-hidden bg-[color-mix(in_srgb,var(--theme-text,#0F172A)_8%,var(--theme-card,#FFFFFF))] sm:aspect-[35/9] lg:aspect-[40/9]"
          onPointerDown={(e) => {
            swipeStart.current = e.clientX
            swipeMoved.current = false
          }}
          onPointerMove={(e) => {
            if (swipeStart.current === null) return
            if (Math.abs(e.clientX - swipeStart.current) > 8) swipeMoved.current = true
          }}
          onPointerUp={(e) => {
            if (swipeStart.current === null || !heroBanners) return
            const delta = e.clientX - swipeStart.current
            swipeStart.current = null
            if (Math.abs(delta) < 48) return
            setBannerPos((prev) => (delta < 0 ? prev + 1 : prev - 1))
          }}
          onMouseEnter={() => setBannerPaused(true)}
          onMouseLeave={() => setBannerPaused(false)}
          onFocus={() => setBannerPaused(true)}
          onBlur={() => setBannerPaused(false)}
        >
          {loading ? (
            <div className="flex h-full w-full items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <Spinner size="large" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--theme-text2,#334155)]">
                  Loading banner
                </span>
              </div>
            </div>
          ) : (
            <motion.div
              className="absolute inset-0 flex h-full w-full will-change-transform"
              initial={false}
              animate={{ x: `${10 - bannerPos * 80}%` }}
              transition={{ duration: bannerNoAnim || reduceMotion ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
            >
              {(heroBanners
                ? [...heroBanners, ...heroBanners, ...heroBanners]
                : [null, null, null]
              ).map((banner, idx) => (
                <div
                  key={`${banner?.id ?? 'fallback'}-${idx}`}
                  className="relative h-full shrink-0 px-1.5 py-0.5"
                  style={{ width: '80%' }}
                >
                  <div className="relative h-full w-full overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)]">
                    <HeroBannerImage
                      banner={banner}
                      onActivate={openBooking}
                      shouldIgnoreClick={() => {
                        if (!swipeMoved.current) return false
                        swipeMoved.current = false
                        return true
                      }}
                    />
                  </div>
                </div>
              ))}
            </motion.div>
          )}

          {heroBanners && heroBanners.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setBannerPos((prev) => prev - 1)
                }}
                className="absolute left-3 top-1/2 z-30 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:flex"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setBannerPos((prev) => prev + 1)
                }}
                className="absolute right-3 top-1/2 z-30 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:flex"
                aria-label="Next slide"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          {heroBanners && heroBanners.length > 1 && (
            <div className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5">
              {heroBanners.map((_, i) => {
                const activeDot = ((bannerPos % heroBanners.length) + heroBanners.length) % heroBanners.length
                const isActive = i === activeDot
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Go to slide ${i + 1}`}
                    onClick={() => setBannerPos(i)}
                    className="rounded-full bg-white transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    style={{
                      width: isActive ? 22 : 8,
                      height: 8,
                      opacity: isActive ? 1 : 0.55,
                    }}
                  />
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── 2b. AD VIDEOS — admin-uploaded promos (storage file or Cloudflare Stream) ── */}
      <AdHomeImages />
      <AdPopup />

      {/* ── 3. CATEGORIES — Blinkit app-style circles, snap-scroll row ───── */}
      <section id="all-services" className={`${section.container} scroll-mt-32 pt-6`}>
        <Reveal className="flex items-end justify-between gap-3 pb-4">
          <h2 className="text-lg font-black tracking-tight text-[var(--theme-text,#0F172A)] sm:text-xl">
            <SlidingText text="Shop by category" direction="up" />
          </h2>
          <Link
            to="/#all-services"
            className="group inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-80"
          >
            <span>See all</span>
            <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </Reveal>
        <div className="-mx-6 flex snap-x gap-5 overflow-x-auto px-6 pb-2 sm:gap-6 md:mx-0 md:px-0">
          {homeCategories.map((cat) => (
            <Link
              key={cat.name}
              to={`/#category-${slugifyCategory(cat.name)}`}
              className="group flex w-20 shrink-0 snap-start flex-col items-center gap-2 sm:w-24"
            >
              <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] shadow-sm transition-all duration-300 group-hover:scale-105 group-hover:border-[var(--theme-p,#1E293B)] group-active:scale-95 sm:h-24 sm:w-24">
                {cat.image_url ? (
                  <img
                    src={cat.image_url}
                    alt={cat.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                  />
                ) : (
                  <span className="font-display text-2xl font-black text-[var(--theme-p,#1E293B)]">
                    {cat.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate text-xs font-bold text-[var(--theme-text,#0F172A)]">
                <SlidingText text={cat.name} direction="up" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── 3b. OFFER TILES — Blinkit-style promo cards from live categories ─ */}
      <section className={`${section.container} pt-4`}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {homeCategories.slice(0, 4).map((cat) => (
            <Link
              key={cat.name}
              to={`/#category-${slugifyCategory(cat.name)}`}
              className="group relative block h-28 overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] sm:h-32"
            >
              {cat.image_url ? (
                <img
                  src={cat.image_url}
                  alt={cat.name}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center font-display text-3xl font-black text-[var(--theme-p,#1E293B)]">
                  {cat.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" aria-hidden="true" />
              <span className="absolute inset-x-0 top-0 p-3">
                <span className="on-image line-clamp-2 block text-sm font-black leading-tight sm:text-base">
                  {cat.name} detailing
                </span>
                <span className="on-image-muted mt-0.5 hidden truncate text-[10px] font-semibold uppercase tracking-wider min-[420px]:block">
                  Book at your doorstep
                </span>
              </span>
              <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                Book now
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* RANDOM PICKS — shuffled services + video ad card in the same grid */}
      {randomServices.length > 0 && (
        <section className={`${section.container} pt-12`}>
          <Reveal className="flex flex-col gap-1 pb-4">
            <h2 className="text-lg font-black tracking-tight text-[var(--theme-text,#0F172A)] sm:text-xl">
              <SlidingText text="Explore more services" direction="up" />
            </h2>
            <p className={`font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
              A fresh mix of doorstep packages, shuffled for you.
            </p>
          </Reveal>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {randomServices.flatMap((s, idx) => {
              const pricing = getServicePricing(s)
              const card = (
                <article
                  key={s.id}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] elev-sm transition-[box-shadow,border-color] duration-300 hover:elev-md hover:border-[var(--theme-p,#1E293B)]"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/services/${s.id}`)}
                    className="relative block aspect-[4/3] w-full cursor-pointer overflow-hidden bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
                    aria-label={`Book ${s.name}`}
                  >
                    <img
                      src={s.image_url || FALLBACK_SERVICE_IMAGE}
                      alt={s.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    {pricing.hasDiscount && (
                      <span className={`absolute left-2 top-2 rounded-md bg-[var(--theme-p,#1E293B)] px-2 py-1 font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)] ${text.tiny}`}>
                        {pricing.discountPercent}% OFF
                      </span>
                    )}
                    {(s.gallery_images?.length || 0) > 0 && (
                      <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-black text-white backdrop-blur-md">
                        +{s.gallery_images?.length} photos
                      </span>
                    )}
                  </button>
                  <div className="flex flex-1 flex-col p-3">
                    <h4 className="line-clamp-2 min-h-[2.25rem] text-xs font-bold leading-snug text-[var(--theme-text,#0F172A)] sm:text-sm">
                      {s.name}
                    </h4>
                    <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                      <div className="flex min-w-0 flex-col">
                        {pricing.hasDiscount && (
                          <span className="text-[10px] font-semibold text-[var(--theme-text2,#334155)] line-through">
                            ₹{formatServicePrice(pricing.originalPrice)}
                          </span>
                        )}
                        <span className="text-sm font-black tabular-nums text-[var(--theme-text,#0F172A)]">
                          ₹{formatServicePrice(pricing.finalPrice)}
                        </span>
                      </div>
                      <AddToCartButton service={s} />
                    </div>
                  </div>
                </article>
              )
              return idx === 3
                ? [card, <AdServiceCard key="random-ad-card" />]
                : [card]
            })}
          </div>
        </section>
      )}

      {/* ── 4. SUBSCRIPTION PROMO — a random active plan, Blinkit-style ─── */}
      <section className={`${section.container} pt-8`}>
        <Reveal>
          <div
            className="relative overflow-hidden rounded-3xl p-5 sm:p-7"
            style={{
              background:
                'linear-gradient(120deg, color-mix(in srgb, var(--theme-p,#1E293B) 92%, #000) 0%, var(--theme-p,#1E293B) 48%, color-mix(in srgb, var(--theme-accent,#475569) 72%, var(--theme-p,#1E293B)) 100%)',
              color: 'var(--theme-btn-text,#fff)',
            }}
          >
            <div className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-[0.22em] opacity-80">RWash subscription</p>
                <h2 className="text-xl font-black leading-tight tracking-tight sm:text-2xl">
                  {featuredPlan
                    ? `${featuredPlan.name} at ₹${formatServicePrice(Number(featuredPlan.price) || 0)}/${featuredPlan.billing_cycle || 'month'}`
                    : 'Regular care, lower price'}
                </h2>
                <p className="max-w-md text-sm font-medium leading-relaxed opacity-85">
                  {featuredPlan?.features?.length
                    ? featuredPlan.features.slice(0, 3).join(' · ')
                    : 'Doorstep washes on a schedule — no booking queues, no surprises.'}
                </p>
              </div>
              <Button asChild size="md" className="shrink-0 bg-[var(--theme-card,#fff)] text-[var(--theme-btn,#1E293B)] hover:bg-white">
                <Link to="/dashboard/subscriptions">View plans</Link>
              </Button>
            </div>
          </div>
        </Reveal>
      </section>

      <AppDownloadSection />

      {/* ── 5b. CATEGORY PRODUCT ROWS — Blinkit-style per-category rails ── */}
      {homeCategories.map((cat) => {
        const items = services.filter((s) => (s.category || 'Standard') === cat.name)
        if (items.length === 0) return null
        return (
          <section key={cat.name} id={`category-${slugifyCategory(cat.name)}`} className={`${section.container} scroll-mt-32 pt-10`}>
            <Reveal className="flex items-end justify-between gap-3 pb-3">
              <h3 className="text-lg font-black tracking-tight text-[var(--theme-text,#0F172A)] sm:text-xl">
                <SlidingText text={`${cat.name} packages`} direction="up" />
              </h3>
            </Reveal>
            <div className="-mx-6 flex snap-x gap-3 overflow-x-auto px-6 pb-2 sm:gap-4 md:mx-0 md:px-0">
              {items.map((s) => {
                const pricing = getServicePricing(s)
                return (
                  <article
                    key={s.id}
                    className="group flex w-40 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] elev-sm transition-[box-shadow,border-color] duration-300 hover:elev-md hover:border-[var(--theme-p,#1E293B)] sm:w-44"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/services/${s.id}`)}
                      className="relative block aspect-[4/3] w-full cursor-pointer overflow-hidden bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
                      aria-label={`Book ${s.name}`}
                    >
                      <img
                        src={s.image_url || FALLBACK_SERVICE_IMAGE}
                        alt={s.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                      {pricing.hasDiscount && (
                        <span className={`absolute left-2 top-2 rounded-md bg-[var(--theme-p,#1E293B)] px-2 py-1 font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)] ${text.tiny}`}>
                          {pricing.discountPercent}% OFF
                        </span>
                      )}
                      {(s.gallery_images?.length || 0) > 0 && (
                        <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-black text-white backdrop-blur-md">
                          +{s.gallery_images?.length} photos
                        </span>
                      )}
                    </button>
                    <div className="flex flex-1 flex-col p-3">
                      <h4 className="line-clamp-2 min-h-[2.25rem] text-xs font-bold leading-snug text-[var(--theme-text,#0F172A)] sm:text-sm">
                        {s.name}
                      </h4>
                      <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                        <div className="flex min-w-0 flex-col">
                          {pricing.hasDiscount && (
                            <span className="text-[10px] font-semibold text-[var(--theme-text2,#334155)] line-through">
                              ₹{formatServicePrice(pricing.originalPrice)}
                            </span>
                          )}
                          <span className="text-sm font-black tabular-nums text-[var(--theme-text,#0F172A)]">
                            ₹{formatServicePrice(pricing.finalPrice)}
                          </span>
                        </div>
                        <AddToCartButton service={s} />
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )
      })}

      {/* BOOKING MODAL GATE */}
      <Modal isOpen={isBookingModalOpen} onClose={() => setIsBookingModalOpen(false)} title="Book Your Wash Slot">
        <BookingForm preselectedServiceId={modalServiceId} onSuccess={() => setIsBookingModalOpen(false)} />
      </Modal>
    </div>
  )
}
