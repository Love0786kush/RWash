// Public booking page.
//
// The success state and the header use the shared Card / Button / type
// scale, so the page matches every other route.

import React, { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { BookingForm } from '../components/BookingForm'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Reveal } from '../components/Motion'
import { heading, page, space, text } from '../lib/size'

export const PublicBooking: React.FC = () => {
  const query = new URLSearchParams(useLocation().search)
  const preselectedServiceId = query.get('serviceId') || ''
  const navigate = useNavigate()
  const [success, setSuccess] = useState(false)

  if (success) {
    return (
      <div className="mx-auto flex min-h-[55vh] w-full max-w-lg flex-col items-center justify-center px-6 py-12 text-center">
        <Reveal className="w-full">
          <Card size="lg" className="flex flex-col items-center gap-6 text-center">
            <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 className="h-10 w-10 stroke-[2.5]" aria-hidden="true" />
            </span>
            <div className="space-y-3">
              <h2 className={`font-black tracking-tight ${heading.section}`}>Appointment placed</h2>
              <p className={`mx-auto max-w-sm font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
                Your wash slot has been successfully requested. You can monitor the detailing progress
                live on your personal dashboard.
              </p>
            </div>
            <div className="flex w-full max-w-xs gap-3 pt-4">
              <Button variant="outline" size="md" className="flex-1" onClick={() => navigate('/')}>
                Go Home
              </Button>
              <Button size="md" className="flex-1" onClick={() => setSuccess(false)}>
                Book Another
              </Button>
            </div>
          </Card>
        </Reveal>
      </div>
    )
  }

  return (
    <div className={`${page.shell} ${space.block}`}>
      <Reveal className="space-y-2 text-center">
        <h1 className={`font-extrabold tracking-tight ${heading.section}`}>
          Book a detailing appointment
        </h1>
        <p className={`font-medium text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
          Schedule your wash slot. Every booking lands instantly in the admin console.
        </p>
      </Reveal>

      <BookingForm
        preselectedServiceId={preselectedServiceId}
        onSuccess={() => setSuccess(true)}
      />
    </div>
  )
}
