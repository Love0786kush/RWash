// Footer — public pages.
//
// One quiet surface instead of the old wave collage: a hairline accent, a
// four-column layout, and a slim bottom bar. Everything is driven by the
// runtime theme's dark tokens so it re-skins with the admin theme editor.

import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Car, Phone, Mail, MapPin } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { text } from '../lib/size'

// Custom SVG social icons (unified 20x20)
const InstagramIcon: React.FC<{ className?: string }> = ({ className = "h-5 w-5" }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.259.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.204-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
  </svg>
)

const FacebookIcon: React.FC<{ className?: string }> = ({ className = "h-5 w-5" }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M9 8H6v4h3v12h5V12h3.642L18 8h-4V6.333C14 5.374 14.5 5 15.5 5H18V0h-3.808C10.592 0 9 1.592 9 4.615V8z"/>
  </svg>
)

const YoutubeIcon: React.FC<{ className?: string }> = ({ className = "h-5 w-5" }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0-3.897.266-4.356 2.62-4.385 8.816.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0 3.897-.266 4.356-2.62 4.385-8.816-.029-6.185-.484-8.549-4.385-8.816zm-10.615 12.816v-8l8 3.993-8 4.007z"/>
  </svg>
)

const TwitterIcon: React.FC<{ className?: string }> = ({ className = "h-5 w-5" }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
  </svg>
)

const slugifyCategory = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export const Footer: React.FC = () => {
  const [businessName, setBusinessName] = useState('RWash – Premium Car Detailing')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('rwash.care@gmail.com')
  const [address, setAddress] = useState('')
  const [socialLinks, setSocialLinks] = useState({
    instagram: 'https://instagram.com/rwash_official',
    facebook: 'https://facebook.com/rwashdetailing',
    youtube: 'https://youtube.com',
    twitter: 'https://twitter.com'
  })
  const [categoryNames, setCategoryNames] = useState<string[]>([])

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data } = await supabase
          .from('public_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle()

        if (data) {
          if (data.business_name) setBusinessName(data.business_name)
          if (data.support_phone) setPhone(data.support_phone)
          if (data.support_email) setEmail(data.support_email)
          if (data.address && data.address.trim().length > 5) setAddress(data.address)
          if (data.social_links) {
            setSocialLinks(prev => ({
              ...prev,
              ...data.social_links
            }))
          }
        }
        const { data: cats } = await supabase
          .from('service_categories')
          .select('name')
          .order('name')
          .limit(8)
        if (cats?.length) setCategoryNames(cats.map((c: any) => String(c.name)))
      } catch (err) {
        console.error('Footer fetch settings error:', err)
      }
    }

    fetchSettings()
  }, [])

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Valid address fallback
  const displayAddress = (address && address.trim().length > 6 && !address.toLowerCase().includes('wssso'))
    ? address
    : 'Jhalana Doongri, near RIICO, Jaipur'

  const exploreLinks = [
    { to: '/', label: 'Home' },
    { to: '/services', label: 'Services' },
    { to: '/about', label: 'About Us' },
    { to: '/contact', label: 'Contact' },
    { to: '/book', label: 'Book a Slot' },
  ]

  const companyLinks = [
    { to: '/privacy', label: 'Privacy Policy' },
    { to: '/terms', label: 'Terms & Conditions' },
    { to: '/login', label: 'Customer Login' },
  ]

  const socials = [
    { href: socialLinks.instagram, label: 'Instagram', Icon: InstagramIcon },
    { href: socialLinks.facebook, label: 'Facebook', Icon: FacebookIcon },
    { href: socialLinks.youtube, label: 'YouTube', Icon: YoutubeIcon },
    { href: socialLinks.twitter, label: 'Twitter', Icon: TwitterIcon },
  ]

  const columnTitle = `${text.tiny} font-extrabold uppercase tracking-[0.2em]`

  return (
    <footer
      className="relative mt-24 overflow-hidden"
      style={{
        backgroundColor: 'var(--theme-dbg, #0f172a)',
        color: 'var(--theme-dtext, #f8fafc)',
      }}
    >
      {/* Hairline accent instead of the old wave collage. */}
      <div
        className="h-px w-full"
        style={{ background: 'linear-gradient(90deg, transparent, var(--theme-dp, #3b82f6), transparent)' }}
      />

      {/* A single, quiet glow keeps the dark surface from feeling flat. */}
      <div
        className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-20 blur-3xl"
        style={{ backgroundColor: 'var(--theme-dp, #3b82f6)' }}
      />

      <div className="relative mx-auto max-w-7xl px-6 py-16 md:px-8">
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
          {/* Brand */}
          <div className="space-y-5">
            <Link to="/" className="group flex items-center gap-3">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:-rotate-6"
                style={{ backgroundColor: 'var(--theme-dp, #3b82f6)', color: '#fff' }}
              >
                <Car className="h-6 w-6" />
              </span>
              <span className="flex flex-col">
                <span className="font-display text-lg font-bold uppercase leading-none tracking-tight text-white">
                  {businessName}
                </span>
                <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.18em] text-white/50">
                  Doorstep Detailing
                </span>
              </span>
            </Link>

            <p className={`max-w-sm font-medium leading-relaxed text-white/60 ${text.body}`}>
              Eco-friendly doorstep car detailing — paint correction, mirror gloss and
              interior decontamination, booked in under two minutes.
            </p>

            <div className="flex flex-wrap gap-2">
              {['Doorstep Service', '20% OFF Offers', 'Phone OTP Login'].map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-white/80"
                >
                  {chip}
                </span>
              ))}
            </div>

            <Link
              to="/book"
              className="inline-flex h-11 items-center justify-center rounded-xl px-5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-white transition-transform duration-200 hover:-translate-y-0.5"
              style={{ backgroundColor: 'var(--theme-dp, #3b82f6)' }}
            >
              Book an Appointment
            </Link>

            <div className="flex items-center gap-2.5 pt-1">
              {socials.map(({ href, label, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:text-white"
                >
                  <Icon className="h-[18px] w-[18px]" />
                </a>
              ))}
            </div>
          </div>

          {/* Explore */}
          <nav aria-label="Explore">
            <h3 className={columnTitle} style={{ color: 'var(--theme-dp, #60a5fa)' }}>
              Explore
            </h3>
            <ul className={`mt-5 space-y-3 font-semibold text-white/75 ${text.body}`}>
              {exploreLinks.map((l) => (
                <li key={l.to}>
                  <Link
                    to={l.to}
                    onClick={scrollToTop}
                    className="transition-colors duration-200 hover:text-white"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Our Services */}
          <nav aria-label="Our Services">
            <h3 className={columnTitle} style={{ color: 'var(--theme-dp, #60a5fa)' }}>
              Our Services
            </h3>
            <ul className={`mt-5 space-y-3 font-semibold text-white/75 ${text.body}`}>
              {(categoryNames.length
                ? categoryNames
                : ['Car Wash', 'Luxury Wash', 'Car Interior Wash and Cleaning', 'Bike Wash', 'Sofa Wash', 'Carpet Wash', 'House Clean']
              ).map((name) => (
                <li key={name}>
                  <Link
                    to={`/#category-${slugifyCategory(name)}`}
                    onClick={scrollToTop}
                    className="transition-colors duration-200 hover:text-white"
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contact */}
          <div>
            <h3 className={columnTitle} style={{ color: 'var(--theme-dp, #60a5fa)' }}>
              Get in touch
            </h3>
            <ul className={`mt-5 space-y-4 font-semibold text-white/75 ${text.body}`}>
              <li>
                <a
                  href={`tel:${phone || '+917852081659'}`}
                  className="flex items-start gap-3 transition-colors duration-200 hover:text-white"
                >
                  <span
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]"
                    style={{ color: 'var(--theme-dp, #60a5fa)' }}
                  >
                    <Phone className="h-4 w-4" />
                  </span>
                  <span>{phone || '+91 78520 81659'}</span>
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${email}`}
                  className="flex items-start gap-3 transition-colors duration-200 hover:text-white"
                >
                  <span
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]"
                    style={{ color: 'var(--theme-dp, #60a5fa)' }}
                  >
                    <Mail className="h-4 w-4" />
                  </span>
                  <span className="break-all">{email}</span>
                </a>
              </li>
              <li className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]"
                  style={{ color: 'var(--theme-dp, #60a5fa)' }}
                >
                  <MapPin className="h-4 w-4" />
                </span>
                <span className="leading-relaxed">{displayAddress}</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className={`mt-14 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 font-semibold text-white/50 sm:flex-row ${text.label}`}>
          <p>
            © {new Date().getFullYear()} {businessName}. All rights reserved.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            {companyLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={scrollToTop}
                className="transition-colors duration-200 hover:text-white"
              >
                {l.label}
              </Link>
            ))}
          </div>

          <button
            onClick={scrollToTop}
            className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/70 transition-all duration-200 hover:-translate-y-0.5 hover:text-white"
          >
            Back to top
          </button>
        </div>
      </div>
    </footer>
  )
}
