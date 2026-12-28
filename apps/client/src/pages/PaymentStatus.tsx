// Payment status — Cashfree return landing (`/payment/status?order_id=…`).
// Asks the server to verify the order; the webhook also settles it server-side.

import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useCart } from '../context/CartContext'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Spinner } from '../components/Spinner'
import { heading, text } from '../lib/size'

type Phase = 'verifying' | 'paid' | 'pending' | 'failed' | 'missing'

export const PaymentStatus: React.FC = () => {
  const [params] = useSearchParams()
  const orderId = params.get('order_id') || ''
  const { clear } = useCart()
  const [phase, setPhase] = useState<Phase>(orderId ? 'verifying' : 'missing')
  const [orderStatus, setOrderStatus] = useState<string | null>(null)

  useEffect(() => {
    if (!orderId) return
    let active = true
    ;(async () => {
      const { data, error } = await supabase.functions.invoke('cashfree-verify', {
        body: { orderId },
      })
      if (!active) return
      const status = String(data?.orderStatus || '').toUpperCase()
      setOrderStatus(status || null)
      if (!error && data?.paid) {
        setPhase('paid')
        clear()
      } else if (['FAILED', 'CANCELLED', 'EXPIRED', 'TERMINATED'].includes(status)) {
        setPhase('failed')
      } else if (error) {
        setPhase('pending')
      } else {
        setPhase('pending')
      }
    })()
    return () => {
      active = false
    }
  }, [orderId, clear])

  const content = {
    verifying: {
      icon: null,
      title: 'Verifying your payment…',
      body: 'Hold on while Cashfree confirms your order with our server.',
    },
    paid: {
      icon: <CheckCircle2 className="h-14 w-14 text-emerald-600" aria-hidden="true" />,
      title: 'Payment successful',
      body: 'Your slot is booked. Track it live from My Bookings.',
    },
    pending: {
      icon: <Clock className="h-14 w-14 text-amber-600" aria-hidden="true" />,
      title: 'Payment is processing',
      body: 'Cashfree has received your payment request. It usually confirms within a minute — check My Bookings shortly.',
    },
    failed: {
      icon: <XCircle className="h-14 w-14 text-rose-600" aria-hidden="true" />,
      title: 'Payment did not go through',
      body: 'No money was charged. You can retry the same booking from My Bookings.',
    },
    missing: {
      icon: <Clock className="h-14 w-14 text-amber-600" aria-hidden="true" />,
      title: 'No payment reference found',
      body: 'This page needs a Cashfree order reference. If you just paid, open My Bookings to see the latest status.',
    },
  }[phase]

  return (
    <div className="mx-auto flex w-full max-w-xl px-5 pb-24 pt-6 md:px-8">
      <Card className="elev-sm w-full space-y-4 p-8 text-center">
        {phase === 'verifying' ? (
          <div className="flex flex-col items-center gap-4">
            <Spinner size="large" />
          </div>
        ) : (
          content.icon
        )}
        <h1 className={`font-black tracking-tight ${heading.section}`}>{content.title}</h1>
        <p className={`mx-auto max-w-sm font-medium leading-relaxed text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
          {content.body}
        </p>
        {orderId && (
          <p className="truncate text-[11px] font-semibold text-[var(--theme-text2,#334155)]">
            Order: {orderId}
            {orderStatus ? ` · ${orderStatus}` : ''}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button asChild>
            <Link to="/dashboard/bookings">My Bookings</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/">Continue shopping</Link>
          </Button>
        </div>
      </Card>
    </div>
  )
}
