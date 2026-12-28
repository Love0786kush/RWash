// Book now — hosts the shared BookingForm and its success state.

import React, { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { CheckCircle2 } from 'lucide-react'
import { BookingForm } from '../components/BookingForm'
import { Button } from '../components/ui/button'
import { Reveal } from '../components/Motion'

export const ClientBookNow: React.FC = () => {
  const query = new URLSearchParams(useLocation().search)
  const preselectedServiceId = query.get('serviceId') || ''
  const navigate = useNavigate()
  const [success, setSuccess] = useState(false)

  if (success) {
    return (
      <motion.div
        className="mx-auto flex min-h-[55vh] max-w-lg flex-col items-center justify-center space-y-6 px-6 py-12 text-center"
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
          <CheckCircle2 className="h-10 w-10 stroke-[2.5]" />
        </span>
        <div className="space-y-3 text-center">
          <h2 className="text-3xl font-black tracking-tight text-[var(--theme-text,#0F172A)]">
            Booking confirmed
          </h2>
          <p className="mx-auto max-w-sm text-xs font-medium leading-relaxed text-[var(--theme-text2,#334155)] md:text-sm">
            Your wash slot has been scheduled. Follow its live progress from your bookings dashboard.
          </p>
        </div>
        <div className="flex w-full max-w-xs gap-3 pt-4">
          <Button variant="outline" className="flex-1" onClick={() => navigate('/dashboard/bookings')}>
            My Bookings
          </Button>
          <Button className="flex-1" onClick={() => setSuccess(false)}>
            Book Another
          </Button>
        </div>
      </motion.div>
    )
  }

  return (
    <div className="space-y-6 text-left">
      <Reveal>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
            Book a detailing appointment
          </h1>
          <p className="mt-0.5 text-xs text-[var(--theme-text2,#334155)]">
            Select your vehicle, choose a package, and pick a slot. Your booking updates live.
          </p>
        </div>
      </Reveal>

      <BookingForm
        preselectedServiceId={preselectedServiceId}
        onSuccess={() => setSuccess(true)}
      />
    </div>
  )
}
