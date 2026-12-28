// Landing page — RWash customer app.
//
// Structure (one idea per section, one screen each):
//   1. Hero — banner slider with a single entrance moment
//   2. Why choose us — three pillars
//   3. Featured services — real catalogue cards
//   4. Detailing academy — the process, told in stages
//   5. Reviews — what customers say
//   6. FAQ — disclosure list
//   7. Closing CTA
//
// Motion comes from Animate UI primitives (tabs, accordion) and the shared
// reveal helpers; nothing decorative animates twice.

import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import {
  ShieldCheck,
  Clock,
  Award,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  MessageSquare,
  Star,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Modal } from '../components/Modal'
import { BookingForm } from '../components/BookingForm'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'
import { Spinner } from '../components/Spinner'
import { Button } from '../components/ui/button'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { Skeleton } from '../components/ui/badge'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../components/ui/accordion'
import { heading, section, text } from '../lib/size'
import { formatServicePrice, getServicePricing } from '../lib/servicePrice'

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
  image_url: string | null;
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

interface BlogArticle {
  id: string;
  title: string;
  category: string;
  image_url: string;
  description: string;
  stage_number: string;
}

interface CustomerReview {
  id: string;
  rating: number;
  comment: string | null;
  customers: { name: string } | null;
  services: { name: string } | null;
}

const FALLBACK_HERO =
  'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=2000&q=80'

const FALLBACK_SERVICE_IMAGE =
  'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=800&q=80'

export const Home: React.FC = () => {
  const [banners, setBanners] = useState<Banner[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [blogs, setBlogs] = useState<BlogArticle[]>([])
  const [reviews, setReviews] = useState<CustomerReview[]>([])
  const [loading, setLoading] = useState(true)
  const [activeBannerIdx, setActiveBannerIdx] = useState(0)
  const swipeStart = useRef<number | null>(null)
  const swipeMoved = useRef(false)
  const heroRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()

  // Scroll-linked drift: the banner moves slower than the page, so the next
  // section slides over it instead of the hero simply disappearing.
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  })
  const heroImageY = useTransform(heroScroll, [0, 1], reduceMotion ? [0, 0] : [0, 90])
  const heroScale = useTransform(heroScroll, [0, 1], reduceMotion ? [1, 1] : [1, 1.08])

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false)
  const [modalServiceId, setModalServiceId] = useState('')

  const fetchHomeContent = useCallback(async () => {
    try {
      const [bannersRes, servicesRes, blogsRes, reviewsRes] = await Promise.all([
        supabase.from('banners').select('*').eq('is_visible', true).order('created_at', { ascending: false }),
        supabase.from('services').select('*').order('created_at', { ascending: false }).limit(3),
        supabase.from('blogs').select('*').order('stage_number', { ascending: true }),
        supabase.from('reviews').select(`
          id,
          rating,
          comment,
          customers (name),
          services (name)
        `).order('created_at', { ascending: false }).limit(3)
      ])

      setBanners((bannersRes.data as Banner[]) || [])
      setServices((servicesRes.data as Service[]) || [])
      setBlogs((blogsRes.data as BlogArticle[]) || [])
      setReviews((reviewsRes.data as any[]) || [])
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

  // Auto-advance the hero. Pauses when the tab is hidden so it never fights
  // the user for attention.
  useEffect(() => {
    if (banners.length <= 1 || reduceMotion) return
    let timer: ReturnType<typeof setInterval> | null = null

    const start = () => {
      if (timer) return
      timer = setInterval(() => {
        setActiveBannerIdx((prev) => (prev + 1) % banners.length)
      }, 6000)
    }
    const stop = () => {
      if (timer) clearInterval(timer)
      timer = null
    }

    const onVisibility = () => (document.hidden ? stop() : start())
    start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [banners, reduceMotion])

  const faqs = [
    {
      q: 'How long does a detailing service take?',
      a: 'Depending on the package, our express exterior wash takes about 20-30 minutes, whereas full interior and exterior detailing can take up to 2-3 hours.',
    },
    {
      q: 'Do I need to book an appointment in advance?',
      a: 'While we welcome walk-ins, we highly recommend booking online in advance to secure your preferred date and time slot, avoiding any wait times.',
    },
    {
      q: 'What products do you use for ceramic coating?',
      a: 'We exclusively use professional-grade, high-silica (SiO2) ceramic coatings that offer long-lasting 6 to 12-month paint protection and chemical resistance.',
    },
    {
      q: 'Do you offer clean water treatments?',
      a: 'Yes, we use eco-friendly biodegradable shampoos and filtered water reclaiming systems to minimize chemical runoff and protect the environment.',
    },
  ]

  const fallbackBlogs: BlogArticle[] = [
    {
      id: 'default-1',
      title: 'The Science of Snow Foam Wash',
      category: 'Foam Wash',
      image_url: FALLBACK_HERO,
      description:
        'Traditional bucket washing drags micro-particles across your clear coat, leaving spiral scratches. Our clean snow foam technique lifts dirt particles safely before any physical mitt contacts the surface.',
      stage_number: 'Stage 01 — Foam Pre-Wash',
    },
    {
      id: 'default-2',
      title: 'Paint Rubbing & Mirror Buffing',
      category: 'Rubbing & Polishing',
      image_url:
        'https://images.unsplash.com/photo-1507136566006-cfc505b114fc?auto=format&fit=crop&w=1200&q=80',
      description:
        'Oxidation, swirl marks, and minor scratches scatter light rays, making your paint look dull and faded. Our multi-stage compounding uses precision orbital machine polishers to level clearcoat imperfections, restoring mirror gloss clarity.',
      stage_number: 'Stage 02 — Paint Correction',
    },
    {
      id: 'default-3',
      title: 'Interior Cabin Sanitization',
      category: 'Interior Detailing',
      image_url:
        'https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=1200&q=80',
      description:
        'Your car cabin gathers invisible mold, dust, and food oils over time. We use medical-grade dry steam vapor extraction to deep-clean air conditioning vents, carpet fibers, and upholstery without soaking them.',
      stage_number: 'Stage 03 — Cabin Deep Extraction',
    },
  ]

  const fallbackReviews: CustomerReview[] = [
    {
      id: '1',
      rating: 5,
      comment:
        'The full ceramic coating exceeded my expectations. Water just slides off, and the shine is unbelievable. Great online booking service!',
      customers: { name: 'David Miller' },
      services: { name: 'Ceramic Coating' },
    },
    {
      id: '2',
      rating: 5,
      comment:
        'Interior detail got rid of all dog hairs and milk stains from kids. The steam sanitization left the car smelling fresh.',
      customers: { name: 'Jessica Taylor' },
      services: { name: 'Interior Detail' },
    },
    {
      id: '3',
      rating: 5,
      comment:
        'Very meticulous exterior wash. Clean wheels, no water spots left behind. The admin system live-notified me once completed.',
      customers: { name: 'Adam Vance' },
      services: { name: 'Express Wash' },
    },
  ]

  const activeBlogsList = blogs.length > 0 ? blogs : fallbackBlogs
  const activeReviewsList = reviews.length > 0 ? reviews : fallbackReviews
  const heroBanners = banners.length > 0 ? banners : null

  const openBooking = (serviceId = '') => {
    setModalServiceId(serviceId)
    setIsBookingModalOpen(true)
  }

  const doorstepTiles = [
    {
      title: 'Car Wash',
      desc: 'Foam wash & polish at home',
      image: 'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=800&q=80',
    },
    {
      title: 'Bike Wash',
      desc: 'Two-wheeler wash & shine',
      image: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
    },
    {
      title: 'Sofa Cleaning',
      desc: 'Shampooing & stain removal',
      image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80',
    },
    {
      title: 'Home Deep Clean',
      desc: 'Kitchen, bath & full home crew',
      image: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=800&q=80',
    },
  ]

  return (
    <div className="relative overflow-x-hidden pb-24">
      {/* ── 1. WE CLEAN AT YOUR DOORSTEP — car, bike, sofa & more ─────── */}
      <section className={`${section.container} pt-28 sm:pt-32`}>
        <Reveal className="max-w-xl space-y-3">
          <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
            Doorstep water wash & detailing
          </span>
          <h1 className={`font-black leading-[1.1] tracking-tight ${heading.page}`}>
            For your car, bike, sofa & more — washed at your door
          </h1>
          <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
            Our crew brings water, machines and eco products to your home. Pick a vehicle
            or a corner of your house — we clean it right where it stands.
          </p>
        </Reveal>

        <Stagger className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {doorstepTiles.map((tile) => (
            <StaggerItem key={tile.title}>
              <Link
                to="/#all-services"
                className="group relative block aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
              >
                <img
                  src={tile.image}
                  alt={tile.title}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  onError={(e) => {
                    const img = e.target as HTMLImageElement
                    if (!img.dataset.failed) {
                      img.dataset.failed = 'true'
                      img.src = FALLBACK_SERVICE_IMAGE
                    }
                  }}
                />
                <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" aria-hidden="true" />
                <span className="absolute inset-x-0 top-0 p-3">
                  <span className="on-image block text-base font-black leading-tight sm:text-lg">{tile.title}</span>
                  <span className="on-image-muted mt-0.5 block text-[10px] font-semibold uppercase tracking-wider sm:text-[11px]">
                    {tile.desc}
                  </span>
                </span>
                <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)] transition-transform duration-300 group-hover:scale-105">
                  Book now
                </span>
              </Link>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      {/* ── 2. WHY CHOOSE US ────────────────────────────────────────────── */}
      <section className={`${section.container} ${section.y}`}>
        <Reveal className={`${section.measure} space-y-3 text-center`}>
          <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
            Excellence Guaranteed
          </span>
          <h2 className={`font-black uppercase tracking-tight ${heading.section}`}>
            Why Choose RWash
          </h2>
          <p className={`font-medium text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
            High-definition detailing that matches your vehicle's standards with professional care.
          </p>
        </Reveal>

        <Stagger className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              title: 'Eco Friendly Clean',
              desc: 'Safe biodegradable products and filtered water treatment setups that keep your car and the environment clean.',
              icon: <ShieldCheck className="h-6 w-6" aria-hidden="true" />,
              badge: 'Safe & Clean',
            },
            {
              title: 'Expert Detailing Staff',
              desc: 'Technicians with continuous certification and training for high-end vehicles.',
              icon: <Award className="h-6 w-6" aria-hidden="true" />,
              badge: 'Certified Pro',
            },
            {
              title: 'Save Scheduling Time',
              desc: 'Book in under two minutes, get instant confirmation, and track your vehicle status live from the dashboard.',
              icon: <Clock className="h-6 w-6" aria-hidden="true" />,
              badge: 'Realtime Booking',
            },
          ].map((item) => (
            <StaggerItem key={item.title}>
              <Card size="lg" className="group h-full transition-transform duration-300 hover:-translate-y-0.5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] text-[var(--theme-p,#1E293B)] transition-transform duration-300 group-hover:scale-105">
                    {item.icon}
                  </div>
                  <Badge tone="accent">{item.badge}</Badge>
                </div>
                <h3 className={`mt-6 font-extrabold tracking-tight ${text.title}`}>{item.title}</h3>
                <p className={`mt-2 font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.body}`}>
                  {item.desc}
                </p>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      {/* ── 3. FEATURED SERVICES ────────────────────────────────────────── */}
      <section className={`${section.container} ${section.y}`}>
        <Reveal className="flex flex-col gap-4 border-b border-[var(--theme-border,#E2E8F0)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className={`font-black uppercase tracking-tight ${heading.section}`}>
              Featured Service Packages
            </h2>
            <p className={`mt-1 font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
              Our most popular wash solutions.
            </p>
          </div>
          <Link
            to="/#all-services"
            className="group inline-flex items-center gap-1 text-xs font-bold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-80"
          >
            <span>View Catalogue</span>
            <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </Reveal>

        {loading ? (
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <Card key={n} size="md" className="overflow-hidden p-5">
                <Skeleton className="h-44 w-full rounded-2xl" />
                <Skeleton className="mt-5 h-5 w-2/3" />
                <Skeleton className="mt-3 h-3 w-full" />
                <Skeleton className="mt-2 h-3 w-4/5" />
              </Card>
            ))}
          </div>
        ) : (
          <Stagger className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {services.slice(0, 3).map((s) => {
              const pricing = getServicePricing(s)

              return (
                <StaggerItem key={s.id}>
                <motion.article
                  whileHover={{ y: -6 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                  className="group flex h-full flex-col overflow-hidden rounded-[var(--card-radius,22px)] border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] elev-sm transition-[box-shadow,border-color,transform] duration-300 hover:elev-md hover:border-[var(--theme-p,#1E293B)]"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]">
                    <img
                      src={s.image_url || FALLBACK_SERVICE_IMAGE}
                      alt={s.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.06]"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement
                        if (!img.dataset.failed) {
                          img.dataset.failed = 'true'
                          img.src = FALLBACK_SERVICE_IMAGE
                        }
                      }}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />

                    <span className="absolute left-4 top-4 inline-flex items-center rounded-full border border-white/30 bg-white/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur-md">
                      {s.category || 'Standard'}
                    </span>
                    {pricing.hasDiscount && (
                      <span className={`absolute right-4 top-4 rounded-full bg-white px-3 py-1 font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)] ${text.tiny}`}>
                        {pricing.discountPercent}% off
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-4">
                      <h3 className={`min-w-0 font-extrabold leading-snug tracking-tight transition-colors duration-200 group-hover:text-[var(--theme-p,#1E293B)] ${text.title}`}>
                        {s.name}
                      </h3>
                      <div className="flex shrink-0 flex-col items-end rounded-xl bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-3 py-1.5">
                        {pricing.hasDiscount && (
                          <span className={`font-bold text-[var(--theme-text2,#334155)] line-through ${text.tiny}`}>
                            ₹{formatServicePrice(pricing.originalPrice)}
                          </span>
                        )}
                        <span className="text-sm font-black tabular-nums text-[var(--theme-p,#1E293B)]">
                          ₹{formatServicePrice(pricing.finalPrice)}
                        </span>
                      </div>
                    </div>

                    <p className="mt-3 line-clamp-2 min-h-[2.75rem] text-sm font-medium leading-relaxed text-[var(--theme-text2,#334155)]">
                      {s.description || 'Professional doorstep detailing tailored for your vehicle.'}
                    </p>

                    <div className="mt-5 border-t border-[var(--theme-border,#E2E8F0)] pt-4">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openBooking(s.id)}
                        className="w-full"
                      >
                        Book now
                      </Button>
                    </div>
                  </div>
                </motion.article>
                </StaggerItem>
              )
            })}
          </Stagger>
        )}
      </section>

      {/* ── 4. DETAILING ACADEMY ────────────────────────────────────────── */}
      <section className={`${section.container} ${section.y}`}>
        <Reveal className={`${section.measure} space-y-3 text-center`}>
          <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
            Detailing Academy
          </span>
          <h2 className={`font-black uppercase tracking-tight ${heading.section}`}>
            Professional Procedures
          </h2>
          <p className={`font-medium text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
            The specialised workflows we use to wash, refine, and protect your vehicle.
          </p>
        </Reveal>

        <div className="mt-12 space-y-24">
          {activeBlogsList.map((b, idx) => (
            <Reveal key={b.id}>
              <div
                className={`flex flex-col items-center gap-10 lg:gap-16 ${
                  idx % 2 === 1 ? 'lg:flex-row-reverse' : 'lg:flex-row'
                }`}
              >
                <div
                  className="relative h-[260px] w-full overflow-hidden border border-[var(--theme-border,#E2E8F0)] sm:h-[340px] md:h-[440px] lg:w-1/2"
                  style={{ borderRadius: 'var(--card-radius, 22px)' }}
                >
                  <img
                    src={b.image_url}
                    alt={b.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-4 top-4 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-[9px] font-black uppercase tracking-wider text-white backdrop-blur-sm">
                    {b.stage_number}
                  </span>
                </div>

                <div className="w-full space-y-5 text-left lg:w-1/2">
                  <span className={`font-bold uppercase tracking-[0.18em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
                    {b.category}
                  </span>
                  <h3 className={`font-black uppercase leading-tight tracking-tight ${heading.section}`}>
                    {b.title}
                  </h3>
                  <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
                    {b.description}
                  </p>

                  <ul className={`space-y-3 font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
                    {[
                      'Professional-grade eco-cleansers that suspend dirt and minimise contact scratching.',
                      'Detailed inspection of finish thickness and texture before any treatment is applied.',
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--theme-p,#1E293B)] text-[10px] font-bold text-white">
                          ✓
                        </span>
                        <span className="font-semibold text-[var(--theme-text,#0F172A)]">{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── 5. REVIEWS ──────────────────────────────────────────────────── */}
      <section className={`${section.container} ${section.y}`}>
        <Reveal className="mx-auto max-w-lg space-y-2 text-center">
          <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
            Client Testimonials
          </span>
          <h2 className={`font-black uppercase tracking-tight ${heading.section}`}>
            What Our Customers Say
          </h2>
        </Reveal>

        <Stagger className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {activeReviewsList.map((item) => (
            <StaggerItem key={item.id}>
              <Card size="md" className="flex h-full flex-col gap-4 text-left">
                <div className="flex gap-1" aria-label={`${item.rating} out of 5 stars`}>
                  {Array.from({ length: item.rating }).map((_, rIdx) => (
                    <Star
                      key={rIdx}
                      className="h-4 w-4 fill-[var(--theme-p,#1E293B)] text-[var(--theme-p,#1E293B)]"
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <p className="flex-1 font-medium italic leading-relaxed text-[var(--theme-text2,#334155)]">
                  “{item.comment || 'Awesome car wash and detailing service! Highly recommended.'}”
                </p>
                <div className="flex items-center justify-between border-t border-[var(--theme-border,#E2E8F0)] pt-4">
                  <div>
                    <div className="text-xs font-black">{item.customers?.name || 'Customer'}</div>
                    <span className={`font-extrabold uppercase tracking-wider text-[var(--theme-p,#1E293B)] ${text.micro}`}>
                      {item.services?.name || 'Wash Package'}
                    </span>
                  </div>
                  <MessageSquare className="h-4 w-4 text-[var(--theme-p,#1E293B)]" aria-hidden="true" />
                </div>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      {/* ── 6. FAQ ──────────────────────────────────────────────────────── */}
      <section className={`mx-auto max-w-3xl px-6 md:px-8 ${section.y}`}>
        <Reveal className="space-y-2 text-center">
          <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
            Common Inquiries
          </span>
          <h2 className={`font-black uppercase tracking-tight ${heading.section}`}>
            Frequently Asked Questions
          </h2>
        </Reveal>

        <Reveal className="mt-10">
          <Accordion type="single" collapsible defaultValue="faq-0" className="space-y-3">
            {faqs.map((faq, idx) => (
              <AccordionItem key={faq.q} value={`faq-${idx}`}>
                <AccordionTrigger>{faq.q}</AccordionTrigger>
                <AccordionContent>{faq.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </section>

      {/* ── 7. CLOSING CTA ──────────────────────────────────────────────── */}
      <section className={`${section.container} ${section.y}`}>
        <Reveal>
          <div
            className="relative overflow-hidden bg-[var(--theme-btn,#1E293B)] px-6 py-14 text-center text-[var(--theme-btn-text,#fff)] md:px-14"
            style={{ borderRadius: 'var(--card-radius, 22px)' }}
          >
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-black/10 blur-3xl" />
            <div className="relative mx-auto max-w-2xl space-y-5">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] backdrop-blur-md">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Slots available this week
              </span>
              <h2 className={`font-black uppercase tracking-tight ${heading.section}`}>
                Your car deserves the professional finish
              </h2>
              <p className={`font-medium text-white/85 ${text.bodyLg}`}>
                Pick a slot, pick a package, and track the whole job live from your dashboard.
              </p>
              <Button
                size="lg"
                onClick={() => openBooking()}
                className="bg-[var(--theme-card,#fff)] text-[var(--theme-btn,#1E293B)] hover:bg-white elev-sm"
              >
                Book a Wash
              </Button>
            </div>
          </div>
        </Reveal>
      </section>

      {/* BOOKING MODAL GATE */}
      <Modal isOpen={isBookingModalOpen} onClose={() => setIsBookingModalOpen(false)} title="Book Your Wash Slot">
        <BookingForm preselectedServiceId={modalServiceId} onSuccess={() => setIsBookingModalOpen(false)} />
      </Modal>
    </div>
  )
}
