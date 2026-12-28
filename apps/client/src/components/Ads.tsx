// Ads — admin-managed promos from the `ads` table (image + video).
// Placements: popup (timed overlay, once per session), home (image/video cards
// on the home page), services (card inserted inside the services grid).
// Videos autoplay muted + loop with no controls (no pause), per ad format.
import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { section, text } from '../lib/size'

interface AdRow {
  id: string
  title: string
  type: 'image' | 'video'
  image_url: string | null
  video_url: string | null
  provider: string
  link_url: string | null
  placement: string
  sort_order: number
}

const POPUP_SEEN_KEY = 'rwash_ad_popup_seen_ids'

function readSeenIds(): string[] {
  try {
    const raw = sessionStorage.getItem(POPUP_SEEN_KEY)
    if (!raw || raw === '1') return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

function useAds(placement: string): AdRow[] {
  const [ads, setAds] = useState<AdRow[]>([])
  useEffect(() => {
    let active = true
    ;(async () => {
      const { data } = await (supabase as any)
        .from('ads')
        .select('id, title, type, image_url, video_url, provider, link_url, placement, sort_order')
        .eq('is_active', true)
        .eq('placement', placement)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(6)
      if (active) setAds(((data as AdRow[]) || []).filter((a) => a.type === 'image' ? a.image_url : a.video_url))
    })()
    return () => {
      active = false
    }
  }, [placement])
  return ads
}

function adHref(linkUrl: string | null): { href: string; external: boolean } | null {
  const href = (linkUrl || '').trim()
  if (!href) return null
  return { href, external: /^https?:\/\//i.test(href) }
}

const AdMedia: React.FC<{ ad: AdRow; className?: string }> = ({ ad, className }) => {
  if (ad.type === 'video' && ad.provider === 'cloudflare' && ad.video_url) {
    return (
      <iframe
        src={ad.video_url}
        title={ad.title}
        className={className}
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
        loading="lazy"
      />
    )
  }
  if (ad.type === 'video' && ad.video_url) {
    return (
      <video
        src={ad.video_url}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        className={className}
      />
    )
  }
  if (ad.image_url) {
    return <img src={ad.image_url} alt={ad.title} loading="lazy" className={className} />
  }
  return null
}

/** Timed popup ads — random order, random delays, image + video both. */
export const AdPopup: React.FC = () => {
  const ads = useAds('popup')
  const [open, setOpen] = useState(false)
  const [queue, setQueue] = useState<AdRow[]>([])
  const [idx, setIdx] = useState(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (ads.length === 0 || queue.length > 0) return
    const seen = readSeenIds()
    const fresh = ads.filter((a) => !seen.includes(a.id)).sort(() => Math.random() - 0.5)
    if (!fresh.length) return
    setQueue(fresh)
    timerRef.current = setTimeout(() => setOpen(true), 6000 + Math.random() * 12000)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ads.length])

  const close = () => {
    const current = queue[idx]
    setOpen(false)
    if (current) {
      try {
        sessionStorage.setItem(POPUP_SEEN_KEY, JSON.stringify([...readSeenIds(), current.id]))
      } catch { /* storage unavailable */ }
    }
    if (idx + 1 < queue.length) {
      timerRef.current = setTimeout(() => {
        setIdx(idx + 1)
        setOpen(true)
      }, 20000 + Math.random() * 20000)
    }
  }

  const ad = queue[idx]
  const link = adHref(ad?.link_url || null)

  return (
    <AnimatePresence>
      {open && ad && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) close()
          }}
          role="dialog"
          aria-modal="true"
          aria-label={ad.title}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 280, damping: 26 }}
            className="relative w-full max-w-md overflow-hidden rounded-3xl bg-[var(--theme-card,#fff)] shadow-2xl"
          >
            <button
              type="button"
              onClick={close}
              aria-label="Close ad"
              className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-5 w-5" />
            </button>
            {link ? (
              link.external ? (
                <a href={link.href} target="_blank" rel="noopener noreferrer" onClick={close} className="block">
                  <AdMedia ad={ad} className="aspect-video w-full object-cover" />
                </a>
              ) : (
                <Link to={link.href} onClick={close} className="block">
                  <AdMedia ad={ad} className="aspect-video w-full object-cover" />
                </Link>
              )
            ) : (
              <AdMedia ad={ad} className="aspect-video w-full object-cover" />
            )}
            <div className="flex items-center justify-between gap-3 p-4">
              <p className="min-w-0 truncate text-sm font-black text-[var(--theme-text,#0F172A)]">{ad.title}</p>
              <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                Offer
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Home placement ads — image/video cards under the video section. */
export const AdHomeImages: React.FC = () => {
  const ads = useAds('home').filter((a) => a.type === 'image')
  if (ads.length === 0) return null

  return (
    <section className={`${section.container} pt-6`} aria-label="Offers">
      <p className="pb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--theme-text2,#334155)]">
        Offers for you
      </p>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        {ads.map((ad) => {
          const link = adHref(ad.link_url)
          const inner = (
            <span className="group relative block aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)]">
              <AdMedia ad={ad} className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" aria-hidden="true" />
              <span className="absolute inset-x-0 bottom-0 block p-3.5">
                <span className="on-image block truncate text-sm font-black sm:text-base">{ad.title}</span>
              </span>
            </span>
          )
          return link ? (
            link.external ? (
              <a key={ad.id} href={link.href} target="_blank" rel="noopener noreferrer" className="block">
                {inner}
              </a>
            ) : (
              <Link key={ad.id} to={link.href} className="block">
                {inner}
              </Link>
            )
          ) : (
            <div key={ad.id}>{inner}</div>
          )
        })}
      </div>
    </section>
  )
}

/** Banner placement — full-width ad strip right under the home banner carousel. */
export const AdBannerVideo: React.FC = () => {
  const ads = useAds('banner')
  const ad = ads[0]
  if (!ad) return null

  const link = adHref(ad.link_url)
  const media = (
    <span className="group relative block aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-black sm:aspect-[21/9]">
      <AdMedia ad={ad} className="absolute inset-0 h-full w-full object-cover" />
      <span className="absolute left-3 top-3 rounded-md bg-black/55 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur-md">
        Offer
      </span>
    </span>
  )

  return (
    <section className={`${section.container} pt-4`} aria-label={ad.title}>
      {link ? (
        link.external ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="block">
            {media}
          </a>
        ) : (
          <Link to={link.href} className="block">
            {media}
          </Link>
        )
      ) : (
        media
      )}
    </section>
  )
}

/** Card inserted inside the services grid (placement 'services'). */
export const AdServiceCard: React.FC = () => {
  const ads = useAds('services')
  const ad = ads[0]

  if (!ad) {
    return (
      <Link
        to="/#all-services"
        className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-p,#1E293B)] p-4 text-[var(--theme-btn-text,#fff)]"
      >
        <div>
          <span className="rounded-md bg-white/20 px-2 py-1 text-[10px] font-black uppercase tracking-wider">Offer</span>
          <p className="mt-3 text-lg font-black leading-tight">Save big on every wash</p>
          <p className="mt-1 text-xs font-semibold opacity-80">Doorstep detailing at your chosen slot.</p>
        </div>
        <span className="mt-4 inline-flex w-fit rounded-full bg-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
          Book now
        </span>
      </Link>
    )
  }

  const link = adHref(ad.link_url)
  const card = (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] elev-sm">
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-black">
        <AdMedia ad={ad} className="absolute inset-0 h-full w-full object-cover" />
        <span className="absolute left-2 top-2 rounded-md bg-[var(--theme-p,#1E293B)] px-2 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)]">
          Offer
        </span>
      </span>
      <span className="flex flex-1 flex-col p-3 sm:p-4">
        <span className={`font-bold uppercase tracking-wider text-[var(--theme-text2,#334155)] ${text.tiny}`}>Sponsored</span>
        <span className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-snug text-[var(--theme-text,#0F172A)]">
          {ad.title}
        </span>
      </span>
    </article>
  )

  if (!link) return card
  return link.external ? (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className="block h-full">
      {card}
    </a>
  ) : (
    <Link to={link.href} className="block h-full">
      {card}
    </Link>
  )
}
