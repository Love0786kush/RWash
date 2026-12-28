// Service detail — BK detailed product screen.
//
// Full description, features, price breakup and extra details up front, with
// related-service suggestions underneath. Mounted at /services/:id.

import React, { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, BadgeCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock, Heart, Home, IndianRupee, Share2, Tag } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Card } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Skeleton } from '../components/ui/badge'
import { Reveal } from '../components/Motion'
import { AddToCartButton } from '../components/AddToCartButton'
import { formatServicePrice, getServicePricing } from '../lib/servicePrice'
import { heading, text } from '../lib/size'

interface ServiceRow {
  id: string
  name: string
  price: number
  offer_price?: number | null
  discount_percent?: number | null
  description: string | null
  category: string | null
  image_url: string | null
  features?: string | null
  duration?: number | null
  gallery_images?: string[] | null
}

const FALLBACK_SERVICE_IMAGE =
  'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=1100&q=80'

const DEFAULT_FEATURES = [
  'Hand washed with eco shampoo',
  'Interior detailed & polished',
  'Doorstep service at your chosen slot',
]

export const ServiceDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const { showToast } = useToast()
  const [service, setService] = useState<ServiceRow | null>(null)
  const [related, setRelated] = useState<ServiceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [zoomOrigin, setZoomOrigin] = useState('50% 50%')
  const [isZooming, setIsZooming] = useState(false)
  const [activeImageIdx, setActiveImageIdx] = useState(0)
  const [galleryPaused, setGalleryPaused] = useState(false)
  const [wishlisted, setWishlisted] = useState(false)
  const reduceMotion = useReducedMotion()
  const mainImageRef = useRef<HTMLDivElement>(null)

  const galleryImages = service
    ? [...new Set([service.image_url, ...(service.gallery_images || [])].filter(Boolean) as string[])]
    : []

  // Smooth auto-slideshow; pauses while the cursor browses or zooms.
  useEffect(() => {
    if (galleryImages.length <= 1 || reduceMotion || galleryPaused) return
    const timer = setInterval(() => {
      setActiveImageIdx((i) => (i + 1) % galleryImages.length)
    }, 3500)
    return () => clearInterval(timer)
  }, [galleryImages.length, reduceMotion, galleryPaused])

  useEffect(() => {
    setActiveImageIdx(0)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [id])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      const { data } = await supabase.from('services').select('*').eq('id', id || '').maybeSingle()
      if (!active) return
      const row = (data as ServiceRow) || null
      setService(row)

      if (row) {
        let query = supabase.from('services').select('*').neq('id', row.id).order('price', { ascending: true }).limit(8)
        if (row.category) query = query.eq('category', row.category)
        const { data: rel } = await query
        if (active) setRelated(((rel as ServiceRow[]) || []).slice(0, 4))
      }
      if (active) setLoading(false)
    }
    load()
    return () => {
      active = false
    }
  }, [id])

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-5 pb-24 pt-2 md:px-8">
        <Skeleton className="aspect-[16/10] w-full rounded-3xl sm:aspect-[21/9]" />
        <Skeleton className="mt-6 h-8 w-2/3" />
        <Skeleton className="mt-3 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-4/5" />
      </div>
    )
  }

  if (!service) {
    return (
      <div className="mx-auto w-full max-w-xl px-5 pb-24 pt-4 text-center md:px-8">
        <h1 className={`font-black tracking-tight ${heading.page}`}>Service not found</h1>
        <p className={`mt-2 font-medium text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
          This package may have been removed from the catalogue.
        </p>
        <Button asChild className="mt-6">
          <Link to="/#all-services">Back to services</Link>
        </Button>
      </div>
    )
  }

  const pricing = getServicePricing(service)
  const features = service.features
    ? service.features.split('\n').map((f) => f.trim()).filter(Boolean)
    : DEFAULT_FEATURES

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-24 md:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs font-semibold text-[var(--theme-text2,#334155)]">
        <Link to="/" className="transition-opacity hover:opacity-75">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to="/#all-services" className="transition-opacity hover:opacity-75">Services</Link>
        {service.category && (
          <>
            <span aria-hidden="true">/</span>
            <Link to={`/#category-${service.category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`} className="transition-opacity hover:opacity-75">
              {service.category}
            </Link>
          </>
        )}
        <span aria-hidden="true">/</span>
        <span className="text-[var(--theme-text,#0F172A)]">{service.name}</span>
      </nav>

      <Link
        to="/#all-services"
        className="group inline-flex items-center gap-1.5 text-xs font-bold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-80"
      >
        <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" aria-hidden="true" />
        All services
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:gap-10">
        {/* Product gallery — Amazon-style cursor zoom + smooth auto-slideshow */}
        <Reveal>
          <div>
            <div
              ref={mainImageRef}
              className="relative aspect-[4/3] cursor-zoom-in overflow-hidden rounded-3xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] [perspective:1200px]"
              onMouseEnter={() => {
                setIsZooming(true)
                setGalleryPaused(true)
              }}
              onMouseLeave={() => {
                setIsZooming(false)
                setGalleryPaused(false)
                setZoomOrigin('50% 50%')
              }}
              onMouseMove={(e) => {
                const rect = mainImageRef.current?.getBoundingClientRect()
                if (!rect) return
                const x = ((e.clientX - rect.left) / rect.width) * 100
                const y = ((e.clientY - rect.top) / rect.height) * 100
                setZoomOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`)
              }}
            >
              <motion.img
                key={galleryImages[activeImageIdx] || FALLBACK_SERVICE_IMAGE}
                src={galleryImages[activeImageIdx] || FALLBACK_SERVICE_IMAGE}
                alt={`${service.name} — photo ${activeImageIdx + 1}`}
                className="h-full w-full object-cover"
                initial={{ opacity: 0, rotateY: reduceMotion ? 0 : 14 }}
                animate={{ opacity: 1, rotateY: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.5, ease: 'easeOut' }}
                style={{
                  transformOrigin: zoomOrigin,
                  scale: isZooming ? 1.9 : 1,
                  transition: isZooming ? 'none' : 'scale 300ms ease-out',
                }}
                onError={(e) => {
                  const img = e.target as HTMLImageElement
                  if (!img.dataset.failed) {
                    img.dataset.failed = 'true'
                    img.src = FALLBACK_SERVICE_IMAGE
                  }
                }}
              />
              {pricing.hasDiscount && (
                <span className={`absolute left-4 top-4 rounded-lg bg-[var(--theme-p,#1E293B)] px-2.5 py-1 font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)] ${text.tiny}`}>
                  {pricing.discountPercent}% OFF
                </span>
              )}
              <div className="absolute right-4 top-4 z-10 flex flex-col gap-2">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => {
                    setWishlisted((v) => !v)
                    showToast(wishlisted ? 'Removed from wishlist' : 'Added to wishlist', 'success')
                  }}
                  aria-label="Add to wishlist"
                  aria-pressed={wishlisted}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/45 backdrop-blur-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <Heart className={`h-5 w-5 ${wishlisted ? 'fill-rose-500 text-rose-500' : 'text-white'}`} aria-hidden="true" />
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(window.location.href)
                      showToast('Link copied', 'success')
                    } catch {
                      showToast('Could not copy link', 'warning')
                    }
                  }}
                  aria-label="Share service"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/45 backdrop-blur-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <Share2 className="h-5 w-5 text-white" aria-hidden="true" />
                </motion.button>
              </div>
              <span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-md">
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                Doorstep service
              </span>
              {galleryImages.length > 1 ? (
                <>
                  <span className="absolute bottom-4 right-4 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-black tabular-nums text-white backdrop-blur-md">
                    {activeImageIdx + 1} / {galleryImages.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveImageIdx((i) => (i - 1 + galleryImages.length) % galleryImages.length)}
                    className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveImageIdx((i) => (i + 1) % galleryImages.length)}
                    className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label="Next photo"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <span className="pointer-events-none absolute bottom-4 right-4 hidden rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md md:block">
                  Hover to zoom
                </span>
              )}
            </div>

            {galleryImages.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Service photos">
                {galleryImages.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeImageIdx}
                    aria-label={`Photo ${idx + 1}`}
                    onClick={() => setActiveImageIdx(idx)}
                    onMouseEnter={() => setActiveImageIdx(idx)}
                    className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)] ${
                      idx === activeImageIdx
                        ? 'border-[var(--theme-p,#1E293B)]'
                        : 'border-[var(--theme-border,#E2E8F0)] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </Reveal>

        {/* Details */}
        <Reveal delay={0.05}>
          <div className="flex flex-col gap-4">
            <div>
              <p className={`font-bold uppercase tracking-[0.18em] text-[var(--theme-p,#1E293B)] ${text.tiny}`}>
                {service.category || 'Standard'}
              </p>
              <h1 className={`mt-1 font-black leading-tight tracking-tight ${heading.page}`}>{service.name}</h1>
              {service.duration ? (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-3 py-1 text-[11px] font-bold text-[var(--theme-p,#1E293B)]">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Approx. {service.duration} mins
                </span>
              ) : null}
            </div>

            <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
              {service.description || 'Professional doorstep detailing tailored for your vehicle.'}
            </p>

            <ul className="space-y-2">
              {features.map((feature, i) => (
                <li key={i} className="flex items-start gap-2 text-sm font-semibold text-[var(--theme-text2,#334155)]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--theme-p,#1E293B)]" aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>

            {pricing.hasDiscount && (
              <p className="text-2xl font-black tabular-nums text-[var(--theme-text,#0F172A)]">
                <span className="mr-2 align-middle text-lg font-black text-emerald-600">↓{pricing.discountPercent}%</span>
                <span className="mr-2 align-middle text-base font-semibold text-[var(--theme-text2,#334155)] line-through">
                  ₹{formatServicePrice(pricing.originalPrice)}
                </span>
                <span className="align-middle">₹{formatServicePrice(pricing.finalPrice)}</span>
              </p>
            )}

            {/* Price breakup */}
            <Card className="elev-sm space-y-2 p-4">
              <div className="flex items-center justify-between text-sm font-semibold text-[var(--theme-text2,#334155)]">
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="h-4 w-4" aria-hidden="true" /> Original price
                </span>
                <span className={pricing.hasDiscount ? 'line-through' : ''}>₹{formatServicePrice(pricing.originalPrice)}</span>
              </div>
              {pricing.hasDiscount && (
                <div className="flex items-center justify-between text-sm font-bold text-emerald-700">
                  <span>Catalogue discount ({pricing.discountPercent}%)</span>
                  <span>−₹{formatServicePrice(pricing.savings)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-[var(--theme-border,#E2E8F0)] pt-2.5 text-base font-black text-[var(--theme-text,#0F172A)]">
                <span className="inline-flex items-center gap-1.5">
                  <IndianRupee className="h-4 w-4" aria-hidden="true" /> You pay
                </span>
                <span className="tabular-nums">₹{formatServicePrice(pricing.finalPrice)}</span>
              </div>
            </Card>

            <div className="flex flex-wrap items-center gap-3">
              <AddToCartButton service={service} size="md" />
              <Button asChild size="md" className="flex-1 sm:flex-none">
                <Link to={`/book?serviceId=${service.id}`}>Book slot</Link>
              </Button>
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--theme-text2,#334155)]">
              <BadgeCheck className="h-3.5 w-3.5 text-[var(--theme-p,#1E293B)]" aria-hidden="true" />
              No hidden charges — final price is locked at checkout.
            </p>
          </div>
        </Reveal>
      </div>

      {/* Suggestions */}
      {related.length > 0 && (
        <section className="mt-12">
          <h2 className={`font-black tracking-tight ${heading.section}`}>You may also like</h2>
          <div className="-mx-5 mt-4 flex snap-x gap-3 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
            {related.map((s) => {
              const p = getServicePricing(s)
              const relFeatures = (s.features ? s.features.split('\n').map((f: string) => f.trim()).filter(Boolean) : []).slice(0, 4)
              return (
                <div key={s.id} className="group relative w-44 shrink-0 snap-start [perspective:1000px] md:w-auto">
                  <div className="relative h-full w-full transition-transform duration-700 [transform-style:preserve-3d]">
                    <article className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] elev-sm transition-[box-shadow,border-color] duration-300 hover:elev-md hover:border-[var(--theme-p,#1E293B)] [backface-visibility:hidden]">
                      <Link to={`/services/${s.id}`} className="relative block aspect-[4/3] overflow-hidden bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]" aria-label={`View ${s.name}`}>
                        <img
                          src={s.image_url || FALLBACK_SERVICE_IMAGE}
                          alt={s.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                        {p.hasDiscount && (
                          <span className={`absolute left-2 top-2 rounded-md bg-[var(--theme-p,#1E293B)] px-2 py-1 font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)] ${text.tiny}`}>
                            {p.discountPercent}% OFF
                          </span>
                        )}
                      </Link>
                      <div className="flex flex-1 flex-col p-3">
                        <h3 className="line-clamp-2 min-h-[2.25rem] text-xs font-bold leading-snug text-[var(--theme-text,#0F172A)] sm:text-sm">
                          <Link to={`/services/${s.id}`} className="transition-colors group-hover:text-[var(--theme-p,#1E293B)]">
                            {s.name}
                          </Link>
                        </h3>
                        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                          <span className="flex min-w-0 flex-col">
                            {p.hasDiscount && (
                              <span className="text-[10px] font-semibold text-[var(--theme-text2,#334155)] line-through">
                                ₹{formatServicePrice(p.originalPrice)}
                              </span>
                            )}
                            <span className="text-sm font-black tabular-nums text-[var(--theme-text,#0F172A)]">
                              ₹{formatServicePrice(p.finalPrice)}
                            </span>
                          </span>
                          <AddToCartButton service={s} />
                        </div>
                      </div>
                    </article>
                    <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-p,#1E293B)] p-3 text-[var(--theme-btn-text,#fff)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
                      <p className="text-[10px] font-black uppercase tracking-wider opacity-70">{s.category || 'RWash'}</p>
                      <h3 className="mt-1 line-clamp-2 text-xs font-bold leading-snug">{s.name}</h3>
                      <ul className="mt-2 flex flex-col gap-1 overflow-hidden">
                        {(relFeatures.length ? relFeatures : ['Doorstep service at your slot', 'Eco-friendly wash', 'Book in 2 minutes']).map((f) => (
                          <li key={f} className="flex items-start gap-1 text-[10px] font-semibold leading-snug opacity-90">
                            <span aria-hidden="true">•</span>
                            <span className="line-clamp-2">{f}</span>
                          </li>
                        ))}
                      </ul>
                      <Link
                        to={`/services/${s.id}`}
                        className="mt-auto rounded-full bg-white px-3 py-1.5 text-center text-[11px] font-black"
                        style={{ color: 'var(--theme-p, #1E293B)' }}
                      >
                        Book now
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
