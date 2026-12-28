// Public About page.
//
// Three chapters: who we are, the numbers, and the principles we work by.
// Motion comes from the shared reveal helpers; the surfaces are the shared
// Card and Button; every size comes from `lib/size.ts`.

import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Award, Car, Clock, Droplets, ShieldCheck, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'
import { heading, page, space, text } from '../lib/size'

export const PublicAbout: React.FC = () => {
  const navigate = useNavigate()
  const [businessName, setBusinessName] = useState('RWash')

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data, error } = await supabase
          .from('public_settings')
          .select('business_name')
          .eq('id', 1)
          .single()

        if (data && !error) {
          setBusinessName(data.business_name)
        }
      } catch (err) {
        console.error('Settings load error:', err)
      }
    }
    fetchSettings()
  }, [])

  const stats = [
    { label: 'Happy Vehicle Owners', val: '12,500+', icon: <Users className="h-5 w-5" aria-hidden="true" /> },
    { label: 'Washes & Detailings', val: '28,000+', icon: <Car className="h-5 w-5" aria-hidden="true" /> },
    { label: 'Water Saved (Liters)', val: '1.2M+', icon: <Droplets className="h-5 w-5" aria-hidden="true" /> },
    { label: 'Rating & Feedback', val: '4.95 ★', icon: <Award className="h-5 w-5" aria-hidden="true" /> },
  ]

  const principles = [
    {
      title: 'Meticulous Care',
      desc: 'We clean every micro-vent, wheel rim, upholstery pore and paint edge with professional precision.',
      icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />,
    },
    {
      title: 'Doorstep Convenience',
      desc: 'No waiting lines at wash stations. Pick your slot and our equipped mobile unit arrives on time.',
      icon: <Clock className="h-5 w-5" aria-hidden="true" />,
    },
    {
      title: 'Eco-Shine Technology',
      desc: 'Using 70% less water with biodegradable shampoo formulas and a high-performance microfibre finish.',
      icon: <Award className="h-5 w-5" aria-hidden="true" />,
    },
  ]

  return (
    <div className={`${page.shell} ${space.page}`}>
      {/* ── 1. STORY ───────────────────────────────────────────────────── */}
      <Reveal className="grid grid-cols-1 items-center gap-12 md:grid-cols-2">
        <div className="space-y-5 text-left">
          <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
            About {businessName}
          </span>
          <h1 className={`font-black uppercase leading-tight tracking-tight ${heading.page}`}>
            We redefine doorstep detailing
          </h1>
          <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
            At <strong className="text-[var(--theme-text,#0F172A)]">{businessName}</strong>, we bring
            premium mobile car washing and ceramic protection right to your home or office. Founded on
            precision, eco-friendly technology and craftsmanship, we treat every vehicle like a masterpiece.
          </p>
          <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
            Our certified detailing specialists use biodegradable formulas, high-pressure micro-foam and
            interior sanitisation systems to deliver a mirror-gloss shine without wasting water.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button size="lg" onClick={() => navigate('/book')}>
              Book Appointment
            </Button>
            <Button size="lg" variant="outline" onClick={() => navigate('/#all-services')}>
              Explore Services
            </Button>
          </div>
        </div>

        <div className="group relative h-96 overflow-hidden border border-[var(--theme-border,#E2E8F0)] elev-md" style={{ borderRadius: 'var(--card-radius, 22px)' }}>
          <img
            src="https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=1000&q=80"
            alt="Car detailing"
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.06]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
          <div className="absolute bottom-6 left-6 z-10 space-y-1">
            <span className="rounded-full border border-white/25 bg-black/45 px-3 py-1 text-[9px] font-black uppercase tracking-[0.16em] text-white backdrop-blur-md">
              Certified Detailing Crew
            </span>
            <p className={`font-bold text-white ${text.bodyLg}`}>100% Water-Conscious Eco Foam Tech</p>
          </div>
        </div>
      </Reveal>

      {/* ── 2. NUMBERS ─────────────────────────────────────────────────── */}
      <Stagger className="grid grid-cols-2 gap-6 md:grid-cols-4">
        {stats.map((s) => (
          <StaggerItem key={s.label}>
            <Card size="md" className="flex h-full flex-col items-center gap-3 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] text-[var(--theme-p,#1E293B)]">
                {s.icon}
              </span>
              <span className="text-2xl font-black tracking-tight">{s.val}</span>
              <span className={`font-semibold text-[var(--theme-text2,#334155)] ${text.body}`}>{s.label}</span>
            </Card>
          </StaggerItem>
        ))}
      </Stagger>

      {/* ── 3. PRINCIPLES ──────────────────────────────────────────────── */}
      <Reveal>
        <div className="relative overflow-hidden border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-btn,#1E293B)] px-6 py-14 text-[var(--theme-btn-text,#fff)] md:px-12" style={{ borderRadius: 'var(--card-radius, 22px)' }}>
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-black/10 blur-3xl" />

          <div className="relative mx-auto max-w-xl space-y-3 text-center">
            <span className={`font-extrabold uppercase tracking-[0.2em] text-white/80 ${text.body}`}>
              Our Promise
            </span>
            <h2 className={`font-black uppercase tracking-tight text-white ${heading.section}`}>
              The core principles driving {businessName}
            </h2>
            <p className={`font-medium text-white/80 ${text.body}`}>
              Uncompromising quality for every car, sedan and luxury SUV.
            </p>
          </div>

          <div className="relative mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {principles.map((v) => (
              <div
                key={v.title}
                className="flex flex-col items-center gap-3 border border-white/15 bg-black/10 p-6 text-center backdrop-blur-sm"
                style={{ borderRadius: 'var(--card-radius, 22px)' }}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 text-white">
                  {v.icon}
                </span>
                <h3 className={`font-extrabold uppercase tracking-tight text-white ${text.lead}`}>{v.title}</h3>
                <p className={`font-medium leading-relaxed text-white/80 ${text.body}`}>{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </Reveal>
    </div>
  )
}
