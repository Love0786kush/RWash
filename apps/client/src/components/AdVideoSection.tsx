// Ad videos — admin-uploaded promos streamed on the home page.
// Provider 'supabase' plays the stored file directly; 'cloudflare' embeds the
// Cloudflare Stream iframe player. Renders nothing while there are no live ads.
import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { section } from '../lib/size'

interface AdVideoRow {
  id: string
  title: string
  video_url: string
  poster_url?: string | null
  provider: 'supabase' | 'cloudflare'
}

export const AdVideoSection: React.FC = () => {
  const [videos, setVideos] = useState<AdVideoRow[]>([])

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data } = await (supabase as any)
        .from('ads')
        .select('id, title, video_url, provider')
        .eq('is_active', true)
        .eq('placement', 'home')
        .eq('type', 'video')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(4)
      if (active) setVideos(((data as AdVideoRow[]) || []).filter((v) => v.video_url))
    })()
    return () => {
      active = false
    }
  }, [])

  if (videos.length === 0) return null

  return (
    <section className={`${section.container} pt-6`} aria-label="RWash offer videos">
      <p className="pb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--theme-text2,#334155)]">
        RWash offers
      </p>
      <div className={videos.length > 1 ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4'}>
        {videos.map((video) => (
          <figure key={video.id} className="flex flex-col gap-2">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-black">
              {video.provider === 'cloudflare' ? (
                <iframe
                  src={video.video_url}
                  title={video.title}
                  className="absolute inset-0 h-full w-full"
                  allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                />
              ) : (
                <video
                  src={video.video_url}
                  poster={video.poster_url || undefined}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </div>
            {video.title && (
              <figcaption className="text-sm font-bold text-[var(--theme-text,#0F172A)]">{video.title}</figcaption>
            )}
          </figure>
        ))}
      </div>
    </section>
  )
}
