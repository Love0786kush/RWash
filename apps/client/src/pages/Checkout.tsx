// Checkout — cart review + slot details, then Cashfree payment.
//
// Flow: create the booking row with the server-stored price breakdown, ask
// the `cashfree-order` edge function for a payment session, then open the
// Cashfree checkout. Cashfree redirects back to /payment/status?order_id=…

import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, MapPin, Minus, Plus, RotateCw, ShieldCheck, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useCart } from '../context/CartContext'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import { Card } from '../components/ui/card'
import { Button, LoadingCircle } from '../components/ui/button'
import { Input, Label, Textarea } from '../components/ui/input'
import { Reveal } from '../components/Motion'
import { formatServicePrice } from '../lib/servicePrice'
import { heading, text } from '../lib/size'

const TIME_SLOTS = [
  '08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM',
  '04:00 PM', '05:00 PM', '06:00 PM',
]

const fieldSurface =
  'w-full rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] px-4 py-3 text-xs font-semibold text-[var(--theme-text,#0F172A)] transition-all duration-200 outline-none focus:border-[var(--theme-p,#1E293B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)]'

const makeClientRef = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let suffix = ''
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  for (const b of bytes) suffix += chars[b % chars.length]
  return `BK-${suffix}`
}

const loadCashfreeSdk = () =>
  new Promise<any>((resolve, reject) => {
    const w = window as any
    if (w.Cashfree) return resolve(w.Cashfree)
    const script = document.createElement('script')
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
    script.async = true
    script.onload = () => resolve(w.Cashfree)
    script.onerror = () => reject(new Error('sdk_load_failed'))
    document.head.appendChild(script)
  })

export const Checkout: React.FC = () => {
  const navigate = useNavigate()
  const { items, setQty, removeItem, originalTotal, finalTotal, savings, count } = useCart()
  const { user, customer } = useClientAuth()
  const { showToast } = useToast()

  const [bookingDate, setBookingDate] = useState('')
  const [bookingTime, setBookingTime] = useState('10:00 AM')
  const [vehicleModel, setVehicleModel] = useState('')
  const [address, setAddress] = useState('')
  const [vehicles, setVehicles] = useState<any[]>([])
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [addressSource, setAddressSource] = useState<'saved' | 'location' | 'manual'>('manual')
  const [summaryFlipped, setSummaryFlipped] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    setBookingDate(tomorrow.toISOString().slice(0, 10))
    if (customer?.address) setAddress(customer.address)
  }, [customer?.id])

  // Saved vehicles (My Vehicles) — checkout par select karne ke liye.
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        let cid = customer?.id || ''
        if (!cid && user) {
          const { data: cust } = await supabase
            .from('customers')
            .select('id')
            .or(`profile_id.eq.${user.id},id.eq.${user.id}${user.phone ? `,phone.eq.${user.phone}` : ''}`)
            .maybeSingle()
          cid = cust?.id || ''
        }
        if (!cid || !active) return
        const { data } = await supabase
          .from('vehicles')
          .select('*')
          .eq('customer_id', cid)
          .order('created_at', { ascending: false })
        if (!active || !data?.length) return
        setVehicles(data)
        const first = data[0]
        setSelectedVehicleId(first.id)
        setVehicleModel(`${first.brand || ''} ${first.model || ''}`.trim())
        setVehicleNumber(first.vehicle_number || '')
      } catch { /* manual entry remains available */ }
    })()
    return () => {
      active = false
    }
  }, [customer?.id, user?.id])

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!user) {
      showToast('Please login to complete payment', 'warning')
      navigate('/login')
      return
    }
    if (items.length === 0) return
    if (!bookingDate) {
      setErrorMsg('Please pick a service date.')
      return
    }
    if (!vehicleModel.trim()) {
      setErrorMsg('Please enter your vehicle model.')
      return
    }
    if (!address.trim()) {
      setErrorMsg('Please enter the doorstep address.')
      return
    }

    // Ek vehicle ke liye ek slot me sirf ek hi booking.
    const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId)
    const regNo = (selectedVehicle?.vehicle_number || vehicleNumber).trim().toUpperCase()
    if (regNo) {
      const { data: clash } = await supabase
        .from('bookings')
        .select('id')
        .eq('vehicle_number', regNo)
        .eq('booking_date', bookingDate)
        .eq('booking_time', bookingTime)
        .in('status', ['Pending', 'Confirmed'])
        .limit(1)
      if (clash && clash.length > 0) {
        setErrorMsg('A booking already exists for this vehicle in this slot. Please pick another time.')
        return
      }
    }

    setPlacing(true)
    try {
      // Resolve / create the customer row for this user.
      let customerId = customer?.id || ''
      if (!customerId) {
        const { data: existing } = await supabase
          .from('customers')
          .select('id')
          .or(`user_id.eq.${user.id},profile_id.eq.${user.id}`)
          .maybeSingle()
        if (existing?.id) {
          customerId = existing.id
        } else {
          const { data: created, error } = await supabase
            .from('customers')
            .insert([{
              user_id: user.id,
              profile_id: user.id,
              name: customer?.name || user.email?.split('@')[0] || 'RWash Customer',
              email: customer?.email || user.email || null,
              phone: customer?.phone || user.phone || null,
              address: address.trim(),
              status: 'Active',
            }])
            .select('id')
            .single()
          if (error) throw error
          customerId = created.id
        }
      }

      const clientRef = makeClientRef()
      const cartSummary = items
        .map((i) => `${i.name} x${i.qty} — ₹${formatServicePrice(i.finalPrice * i.qty)}`)
        .join('; ')
      const phoneDigits = (customer?.phone || user.phone || '').replace(/\D/g, '').slice(-10)

      const { error: bookingError } = await supabase.from('bookings').insert([{
        customer_id: customerId,
        client_id: clientRef,
        vehicle_type: selectedVehicle
          ? `${selectedVehicle.brand || ''} ${selectedVehicle.model || vehicleModel}`.trim()
          : `${vehicleModel.trim()} (Sedan)`,
        vehicle_id: selectedVehicle?.id || null,
        vehicle_number: regNo || null,
        service_id: items[0].serviceId,
        booking_date: bookingDate,
        booking_time: bookingTime,
        status: 'Pending',
        booking_source: 'website',
        notes: `[Cashfree checkout] ${cartSummary}`,
        discount_amount: savings,
        price_breakdown: {
          list_price: originalTotal,
          service_discount_amount: savings,
          coupon_discount_amount: 0,
          total_discount: savings,
          total: finalTotal,
          cart: { items: items.map((i) => ({ service_id: i.serviceId, qty: i.qty })) },
        },
        address: address.trim(),
        customer_name: customer?.name || 'RWash Customer',
        customer_phone: phoneDigits || null,
        customer_email: customer?.email || user.email || null,
        payment_method: 'Cashfree',
      }])
      if (bookingError) throw bookingError

      const { data: order, error: orderError } = await supabase.functions.invoke('cashfree-order', {
        body: { bookingId: clientRef },
      })
      if (orderError || !order?.paymentSessionId) {
        throw new Error(order?.error ? `Payment could not start (${order.error}). Your booking is saved — retry from My Bookings.` : 'Payment could not start. Your booking is saved — retry from My Bookings.')
      }

      const CashfreeCtor = await loadCashfreeSdk()
      const mode = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? 'sandbox' : 'production'
      const cashfree = CashfreeCtor({ mode })
      await cashfree.checkout({ paymentSessionId: order.paymentSessionId, redirectTarget: '_self' })
    } catch (err: any) {
      console.error('Checkout error:', err)
      setErrorMsg(err?.message || 'Checkout failed. Please try again.')
      setPlacing(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto w-full max-w-xl px-5 pb-24 pt-4 text-center md:px-8">
        <h1 className={`font-black tracking-tight ${heading.page}`}>Your cart is empty</h1>
        <p className={`mt-2 font-medium text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
          Add a detailing package and it will show up here.
        </p>
        <Button asChild className="mt-6">
          <Link to="/#all-services">Browse services</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-24 md:px-8">
      <Link
        to="/"
        className="group inline-flex items-center gap-1.5 text-xs font-bold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-80"
      >
        <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" aria-hidden="true" />
        Continue shopping
      </Link>
      <h1 className={`mt-3 font-black tracking-tight ${heading.page}`}>Checkout</h1>

      <div className="mt-5 flex max-w-xl items-center" aria-label="Checkout steps">
        {[
          { n: 1, label: 'Address & Slot', done: Boolean(address.trim() && bookingDate && vehicleModel.trim()) },
          { n: 2, label: 'Order Summary', done: items.length > 0 },
          { n: 3, label: 'Payment', done: false },
        ].map((step, i, arr) => (
          <React.Fragment key={step.n}>
            {i > 0 && (
              <span
                className="mx-2 h-0.5 flex-1 rounded bg-[var(--theme-border,#E2E8F0)]"
                style={step.n <= 2 ? { backgroundColor: 'var(--theme-p, #1E293B)' } : undefined}
                aria-hidden="true"
              />
            )}
            <span className="flex items-center gap-2">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-black"
                style={{
                  backgroundColor: step.done || step.n === 2 ? 'var(--theme-p, #1E293B)' : 'transparent',
                  color: step.done || step.n === 2 ? '#FFFFFF' : 'var(--theme-text2, #334155)',
                  border: '2px solid var(--theme-p, #1E293B)',
                }}
              >
                {step.done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : step.n}
              </span>
              <span
                className="hidden text-xs sm:block"
                style={{
                  color: step.n === 2 ? 'var(--theme-text, #0F172A)' : 'var(--theme-text2, #334155)',
                  fontWeight: step.n === 2 ? 900 : 700,
                }}
              >
                {step.label}
              </span>
            </span>
            {i === arr.length - 1 ? null : null}
          </React.Fragment>
        ))}
      </div>

      <form onSubmit={handlePay} className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* Left: items + slot details */}
        <div className="space-y-6">
          <Reveal>
            <Card className="elev-sm p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-wider text-[var(--theme-text2,#334155)]">
                    Deliver to:
                  </p>
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-black text-[var(--theme-text,#0F172A)]">
                    {customer?.name || 'Guest'}
                    <span className="rounded bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                      Home
                    </span>
                  </p>
                  <p className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold leading-relaxed text-[var(--theme-text2,#334155)]">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{address.trim() || 'Add your doorstep address in Slot & car details below.'}</span>
                  </p>
                  {(customer?.phone || user?.phone) && (
                    <p className="mt-1 text-sm font-semibold text-[var(--theme-text2,#334155)]">
                      {customer?.phone || user?.phone}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => document.getElementById('checkout-details')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  className="shrink-0 rounded-lg border border-[var(--theme-border,#E2E8F0)] px-3.5 py-2 text-xs font-black text-[var(--theme-p,#1E293B)] transition-colors hover:border-[var(--theme-p,#1E293B)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
                >
                  Change
                </button>
              </div>
            </Card>
          </Reveal>

          <Reveal>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--theme-text,#0F172A)]">Order Summary</h2>
              <button
                type="button"
                onClick={() => setSummaryFlipped((v) => !v)}
                aria-pressed={summaryFlipped}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--theme-border,#E2E8F0)] px-3 py-1.5 text-[11px] font-black text-[var(--theme-p,#1E293B)] transition-colors hover:border-[var(--theme-p,#1E293B)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                {summaryFlipped ? 'View items' : 'Price breakup'}
              </button>
            </div>
            <div className="[perspective:1000px]">
              <div
                className="relative transition-transform duration-700 [transform-style:preserve-3d]"
                style={{ transform: summaryFlipped ? 'rotateY(180deg)' : undefined }}
              >
                <div className="[backface-visibility:hidden]">
            <Card className="elev-sm divide-y divide-[var(--theme-border,#E2E8F0)] p-0">
              {items.map((item) => (
                <div key={item.serviceId} className="flex items-center gap-3 p-4">
                  <Link to={`/services/${item.serviceId}`} className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]" aria-label={`View ${item.name}`}>
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center font-display text-base font-black text-[var(--theme-p,#1E293B)]">
                        {item.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--theme-text,#0F172A)]">{item.name}</p>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--theme-text2,#334155)]">
                      {item.discountPercent > 0 && (
                        <span className="mr-1.5 line-through">₹{formatServicePrice(item.originalPrice)}</span>
                      )}
                      <span className="font-black text-[var(--theme-text,#0F172A)]">₹{formatServicePrice(item.finalPrice)}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center rounded-lg border-2 border-[var(--theme-p,#1E293B)]" role="group" aria-label={`${item.name} quantity`}>
                    <button type="button" onClick={() => setQty(item.serviceId, item.qty - 1)} className="px-2 py-1.5 text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70" aria-label={`Decrease ${item.name}`}>
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-6 text-center text-xs font-black tabular-nums text-[var(--theme-p,#1E293B)]">{item.qty}</span>
                    <button type="button" onClick={() => setQty(item.serviceId, item.qty + 1)} className="px-2 py-1.5 text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70" aria-label={`Increase ${item.name}`}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.serviceId)}
                    className="shrink-0 rounded-lg p-2 text-[var(--theme-text2,#334155)] transition-colors hover:text-rose-600"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </Card>
                </div>
                <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-p,#1E293B)] p-5 text-[var(--theme-btn-text,#fff)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <h3 className="text-sm font-black uppercase tracking-wider">Price breakup</h3>
                  <div className="mt-4 space-y-2 text-sm font-semibold">
                    <div className="flex justify-between">
                      <span>Selling price</span>
                      <span>₹{formatServicePrice(originalTotal)}</span>
                    </div>
                    {savings > 0 && (
                      <div className="flex justify-between text-emerald-300">
                        <span>Discounts</span>
                        <span>−₹{formatServicePrice(savings)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Doorstep fee</span>
                      <span>FREE</span>
                    </div>
                    <div className="flex justify-between border-t border-white/20 pt-2.5 text-base font-black">
                      <span>Total</span>
                      <span>₹{formatServicePrice(finalTotal)}</span>
                    </div>
                  </div>
                  <div className="mt-4 space-y-1 border-t border-white/20 pt-3 text-xs font-semibold opacity-90">
                    <p>{bookingDate} • {bookingTime}</p>
                    <p className="line-clamp-2">{vehicleModel || 'Vehicle not set'}</p>
                    <p className="line-clamp-2">{address || 'Address not set'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSummaryFlipped(false)}
                    className="mt-auto w-fit rounded-full bg-white px-4 py-2 text-xs font-black"
                    style={{ color: 'var(--theme-p, #1E293B)' }}
                  >
                    Back to items
                  </button>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.05}>
            <Card id="checkout-details" className="elev-sm scroll-mt-32 space-y-4 p-5">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--theme-text,#0F172A)]">Slot & car details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="checkout-vehicle-select">Your vehicle (saved)</Label>
                  <select
                    id="checkout-vehicle-select"
                    value={selectedVehicleId}
                    onChange={(e) => {
                      const id = e.target.value
                      setSelectedVehicleId(id)
                      const v = vehicles.find((x) => x.id === id)
                      if (v) {
                        setVehicleModel(`${v.brand || ''} ${v.model || ''}`.trim())
                        setVehicleNumber(v.vehicle_number || '')
                      }
                    }}
                    className={fieldSurface}
                  >
                    <option value="">Enter vehicle manually</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {`${v.brand || ''} ${v.model || ''}`.trim()} • {v.vehicle_number}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="checkout-reg">Registration number</Label>
                  <Input
                    id="checkout-reg"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. RJ14 AB 1234"
                  />
                </div>
                <div>
                  <Label htmlFor="checkout-date">Service date</Label>
                  <Input id="checkout-date" type="date" value={bookingDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setBookingDate(e.target.value)} required />
                </div>
                <div>
                  <Label htmlFor="checkout-time">Time slot</Label>
                  <select id="checkout-time" value={bookingTime} onChange={(e) => setBookingTime(e.target.value)} className={fieldSurface} required>
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="checkout-vehicle">Vehicle model</Label>
                  <Input id="checkout-vehicle" value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} placeholder="e.g. Hyundai Creta" required />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="checkout-address-source">Address from</Label>
                  <select
                    id="checkout-address-source"
                    value={addressSource}
                    onChange={(e) => {
                      const src = e.target.value as 'saved' | 'location' | 'manual'
                      setAddressSource(src)
                      if (src === 'saved') {
                        setAddress(customer?.address || '')
                      } else if (src === 'location') {
                        try {
                          const label = localStorage.getItem('rwash-location-label')
                          if (label) setAddress(label)
                        } catch { /* ignore */ }
                      }
                    }}
                    className={fieldSurface}
                  >
                    <option value="saved" disabled={!customer?.address}>
                      Saved address{customer?.address ? ` — ${customer.address}` : ''}
                    </option>
                    <option value="location">Current location</option>
                    <option value="manual">Enter manually</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="checkout-address">Doorstep address</Label>
                  <Textarea id="checkout-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Full address where the crew should reach" required />
                </div>
              </div>
            </Card>
          </Reveal>
        </div>

        {/* Right: bill */}
        <Reveal delay={0.08}>
          <Card className="elev-sm h-fit space-y-3 p-5 lg:sticky lg:top-28">
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--theme-text,#0F172A)]">
              Price Details <span className="normal-case text-[var(--theme-text2,#334155)]">({count} {count === 1 ? 'item' : 'items'})</span>
            </h2>
            <div className="flex justify-between text-sm font-semibold text-[var(--theme-text2,#334155)]">
              <span className="border-b border-dotted border-[var(--theme-text2,#334155)]">Selling Price</span>
              <span>₹{formatServicePrice(originalTotal)}</span>
            </div>
            {savings > 0 && (
              <div className="flex justify-between text-sm font-bold text-emerald-700">
                <span>Discounts</span>
                <span>−₹{formatServicePrice(savings)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-[var(--theme-text2,#334155)]">
              <span>Doorstep fee</span>
              <span className="font-bold text-emerald-700">FREE</span>
            </div>
            <div className="flex justify-between border-t border-[var(--theme-border,#E2E8F0)] pt-3 text-base font-black text-[var(--theme-text,#0F172A)]">
              <span>Total Amount</span>
              <span className="tabular-nums">₹{formatServicePrice(finalTotal)}</span>
            </div>
            {savings > 0 && (
              <p className="rounded-xl bg-emerald-500/10 px-3 py-2.5 text-center text-xs font-black text-emerald-700">
                You'll save ₹{formatServicePrice(savings)} on this order!
              </p>
            )}
            {errorMsg && (
              <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700" role="alert">{errorMsg}</p>
            )}
            <Button type="submit" size="md" className="w-full" disabled={placing} aria-busy={placing}>
              {placing ? <LoadingCircle /> : `Continue & Pay ₹${formatServicePrice(finalTotal)}`}
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[var(--theme-text2,#334155)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Secure payment via Cashfree
            </p>
            {!user && (
              <p className="text-center text-[11px] font-semibold text-[var(--theme-text2,#334155)]">
                You will be asked to login before payment.
              </p>
            )}
          </Card>
        </Reveal>
      </form>
    </div>
  )
}
