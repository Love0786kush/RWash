// Privacy policy.
//
// The surface is the shared Card; the banner is the shared theme button
// colour. Every size comes from `lib/size.ts`.

import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Eye, Lock, ShieldCheck, UserCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Reveal } from '../components/Motion'
import { heading, page, space, text } from '../lib/size'

export const PrivacyPolicy: React.FC = () => {
  const navigate = useNavigate()
  const [businessName, setBusinessName] = useState('RWash')

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data } = await supabase
          .from('public_settings')
          .select('business_name')
          .eq('id', 1)
          .single()
        if (data?.business_name) {
          setBusinessName(data.business_name)
        }
      } catch (err) {
        console.error('Settings fetch error:', err)
      }
    }
    fetchSettings()
  }, [])

  const sections = [
    {
      icon: <Eye className="h-5 w-5" aria-hidden="true" />,
      title: '1. Information We Collect',
      body: 'When you create an account, schedule a car wash, or subscribe to a detailing plan, we collect the personal details needed to deliver premium service right to your doorstep:',
      points: [
        'Personal identity: full name, email address, phone number.',
        'Vehicle details: make, model, license plate number and vehicle type.',
        'Location and address: the GPS location our mobile unit dispatches to.',
        'Payment logs: transaction references and payment method preferences.',
      ],
    },
    {
      icon: <Lock className="h-5 w-5" aria-hidden="true" />,
      title: '2. How We Use Your Data',
      body: 'We strictly use your information to ensure seamless detailing service execution:',
      points: [
        'To dispatch certified detailing crews to your specified location on time.',
        'To send real-time SMS and email notifications about booking updates and invoices.',
        'To manage your recurring subscription plans and vehicle maintenance schedules.',
        'To continuously improve our eco-friendly washing formulas and service efficiency.',
      ],
    },
    {
      icon: <UserCheck className="h-5 w-5" aria-hidden="true" />,
      title: '3. Data Security & Confidentiality',
      body: 'We enforce industry-standard Row Level Security (RLS), SSL 256-bit encryption and secure cloud databases. We never sell, rent or lease your credentials or address data to third-party advertisers.',
      points: [],
    },
    {
      icon: <Bell className="h-5 w-5" aria-hidden="true" />,
      title: '4. Your Privacy Rights',
      body: 'You maintain full control over your information. At any point you can:',
      points: [
        'Update your profile, phone number and vehicle list inside the customer portal.',
        'Request a complete export of your detailing service history and invoices.',
        'Request account deletion or data erasure by writing to our support desk.',
      ],
    },
  ]

  return (
    <div className={`${page.shell} ${space.page}`}>
      {/* ── Header banner ──────────────────────────────────────────────── */}
      <Reveal className="relative overflow-hidden border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-btn,#1E293B)] p-8 text-[var(--theme-btn-text,#fff)] md:p-12" style={{ borderRadius: 'var(--card-radius, 22px)' }}>
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="relative z-10 space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Legal & Trust
          </span>
          <h1 className={`font-black uppercase tracking-tight text-white ${heading.page}`}>
            Privacy Policy
          </h1>
          <p className={`max-w-2xl font-medium text-white/85 ${text.bodyLg}`}>
            Your trust is our most valuable asset. Learn how {businessName} collects, protects and handles
            your personal information for our doorstep detailing services.
          </p>
          <p className={`pt-2 font-semibold text-white/70 ${text.label}`}>
            Last updated: {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
      </Reveal>

      {/* ── Sections ───────────────────────────────────────────────────── */}
      <div className="space-y-6">
        {sections.map((section) => (
          <Card key={section.title} size="lg" className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] text-[var(--theme-p,#1E293B)]">
                {section.icon}
              </span>
              <h2 className={`font-black uppercase tracking-tight ${text.title}`}>{section.title}</h2>
            </div>
            <p className={`font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.body}`}>
              {section.body}
            </p>
            {section.points.length > 0 && (
              <ul className={`list-disc space-y-2 pl-5 font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
                {section.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>

      {/* ── Help box ───────────────────────────────────────────────────── */}
      <Card size="lg" className="flex flex-col items-center justify-between gap-4 sm:flex-row">
        <div>
          <h3 className={`font-black uppercase tracking-tight ${text.lead}`}>Have privacy concerns?</h3>
          <p className={`mt-0.5 font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
            Our compliance team is ready to answer any questions.
          </p>
        </div>
        <Button size="md" onClick={() => navigate('/contact')}>
          Contact Support
        </Button>
      </Card>
    </div>
  )
}
