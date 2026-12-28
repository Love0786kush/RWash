// App download promo — phone mockup ke andar live video ad chalta hai.
// Video ad `ads` table se aata hai (placement 'home', type 'video'); na ho to
// ek service image fallback dikhta hai. Download button abhi toast deta hai
// kyunki Android app store par abhi live nahi hai.
import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, MapPin, Star, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { section } from '../lib/size'

const FALLBACK_SCREEN_IMAGE =
  'https://ehwmwqqetgcbswzyhwod.supabase.co/storage/v1/object/public/rwash-images/categories/cat_car-wash_1797610086.jpg'

const POINTS = [
  'Book doorstep car, bike, sofa and home cleaning in one tap',
  'Watch video offers and 20% OFF deals first',
  'Instant phone OTP login — no password to remember',
]

export const AppDownloadSection: React.FC = () => {
  const [media, setMedia] = useState<{ kind: 'video' | 'image' | 'iframe'; url: string } | null>(null)
  const { showToast } = useToast()

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data } = await (supabase as any)
        .from('ads')
        .select('type, image_url, video_url, provider')
        .eq('is_active', true)
        .eq('placement', 'home')
        .order('sort_order', { ascending: true })
        .limit(4)
      const rows = (data as any[]) || []
      const found =
        rows.find((a) => a.type === 'video' && a.provider === 'supabase' && a.video_url) ||
        rows.find((a) => a.type === 'image' && a.image_url) ||
        rows.find((a) => a.video_url)
      if (!active || !found) return
      if (found.type === 'video' && found.video_url) {
        setMedia({ kind: found.provider === 'cloudflare' ? 'iframe' : 'video', url: found.video_url })
      } else if (found.image_url) {
        setMedia({ kind: 'image', url: found.image_url })
      }
    })()
    return () => {
      active = false
    }
  }, [])

  return (
    <section className={`${section.container} pt-12`} aria-label="Download RWash app">
      <div className="grid items-center gap-6 overflow-hidden rounded-3xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,var(--theme-card,#fff))] lg:grid-cols-2">
        {/* Copy */}
        <div className="flex flex-col gap-4 p-7 sm:p-10">
          <span className="w-fit rounded-full bg-[var(--theme-btn,#1E293B)] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)]">
            Download App
          </span>
          <h2 className="text-2xl font-black tracking-tight text-[var(--theme-text,#0F172A)] sm:text-3xl">
            RWash app — car wash without the queue
          </h2>
          <ul className="flex flex-col gap-2">
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2 text-sm font-semibold text-[var(--theme-text2,#334155)]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => showToast('Android app coming soon — book from the website for now', 'info')}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--theme-btn,#1E293B)] px-5 text-sm font-black text-[var(--theme-btn-text,#fff)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download App
            </button>
            <Link
              to="/book"
              className="inline-flex h-11 items-center rounded-full border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] px-5 text-sm font-black text-[var(--theme-text,#0F172A)] transition-colors hover:border-[var(--theme-p,#1E293B)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
            >
              Book on website
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] px-3 py-1.5 text-xs font-black text-[var(--theme-text,#0F172A)]">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              4.9 Rating
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] px-3 py-1.5 text-xs font-black text-[var(--theme-text,#0F172A)]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              25,000+ Happy Customers
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] px-3 py-1.5 text-xs font-black text-[var(--theme-text,#0F172A)]">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Doorstep Service
            </span>
          </div>
        </div>

        {/* Phone mockup with live video ad inside */}
        <div className="flex justify-center pb-8 pt-2 lg:py-10">
          <div className="relative w-[250px] -rotate-1 overflow-hidden rounded-[2.6rem] border-[10px] border-black bg-black shadow-2xl sm:w-[280px]">
            <div className="relative aspect-[9/19] w-full overflow-hidden bg-black">
              {media?.kind === 'iframe' ? (
                <iframe
                  src={media.url}
                  title="RWash offer video"
                  className="absolute inset-0 h-full w-full"
                  allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              ) : media?.kind === 'video' ? (
                <video
                  src={media.url}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <img
                  src={media?.kind === 'image' ? media.url : FALLBACK_SCREEN_IMAGE}
                  alt="RWash car wash"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              {/* Notch */}
              <span className="absolute left-1/2 top-2 z-10 h-5 w-24 -translate-x-1/2 rounded-full bg-black" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
