// Terms & conditions.
//
// The surface is the shared Card; the banner is the shared theme button
// colour. Every size comes from `lib/size.ts`.

import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calendar, CheckCircle2, CreditCard, FileText, ShieldAlert } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Reveal } from '../components/Motion'
import { heading, page, space, text } from '../lib/size'

export const TermsConditions: React.FC = () => {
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
      icon: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
      title: '1. Doorstep Detailing Service Terms',
      body: 'By placing a booking through our portal or app, you agree that:',
      points: [
        'You own or have legal authority over the vehicle requested for cleaning.',
        'You will ensure safe access to the vehicle location (driveway, apartment parking or approved slot) and electrical/water access if specified.',
        'All valuable personal belongings inside the vehicle should be removed prior to interior steam or vacuum detailing.',
      ],
    },
    {
      icon: <Calendar className="h-5 w-5" aria-hidden="true" />,
      title: '2. Booking, Rescheduling & Cancellations',
      body: 'We value your time and allocate dedicated detailing teams for every scheduled slot:',
      points: [
        'Free rescheduling: you can modify your appointment up to 2 hours prior to the slot time without any penalty.',
        'Cancellation window: cancellations made at least 3 hours before arrival receive a 100% refund to the original payment source.',
        `Weather delays: in heavy rain or severe weather, ${businessName} reserves the right to re-align your slot with prior confirmation for safety.`,
      ],
    },
    {
      icon: <CreditCard className="h-5 w-5" aria-hidden="true" />,
      title: '3. Payments, Pricing & Subscriptions',
      body: 'All prices listed on our portal are transparent, with no hidden surcharges. For monthly subscription plans:',
      points: [
        'Subscriptions auto-renew according to your chosen cycle (monthly or quarterly).',
        'You can pause or cancel your subscription plan at any time through the customer dashboard.',
        'Invoices are automatically generated and downloadable after every completed service.',
      ],
    },
    {
      icon: <ShieldAlert className="h-5 w-5" aria-hidden="true" />,
      title: '4. Pre-Inspection & Liability',
      body: `Our detailing experts perform a quick digital pre-wash inspection. ${businessName} takes extreme care with pH-neutral products. Pre-existing paint chips, deep scratches or mechanical flaws noted prior to service will be logged in the booking record.`,
      points: [],
    },
  ]

  return (
    <div className={`${page.shell} ${space.page}`}>
      {/* ── Header banner ──────────────────────────────────────────────── */}
      <Reveal className="relative overflow-hidden border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-btn,#1E293B)] p-8 text-[var(--theme-btn-text,#fff)] md:p-12" style={{ borderRadius: 'var(--card-radius, 22px)' }}>
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="relative z-10 space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Service Agreement
          </span>
          <h1 className={`font-black uppercase tracking-tight text-white ${heading.page}`}>
            Terms & Conditions
          </h1>
          <p className={`max-w-2xl font-medium text-white/85 ${text.bodyLg}`}>
            Please read these terms carefully before booking any car wash or detailing service with {businessName}.
          </p>
          <p className={`pt-2 font-semibold text-white/70 ${text.label}`}>
            Effective date: {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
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
          <h3 className={`font-black uppercase tracking-tight ${text.lead}`}>Questions regarding terms?</h3>
          <p className={`mt-0.5 font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
            Reach out to our customer support desk for assistance.
          </p>
        </div>
        <Button size="md" onClick={() => navigate('/contact')}>
          Contact Us
        </Button>
      </Card>
    </div>
  )
}
