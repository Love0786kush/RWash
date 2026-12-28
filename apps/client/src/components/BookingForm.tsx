import React, { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Lock, Plus, QrCode, CheckCircle2, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatServicePrice, getServicePricing } from '../lib/servicePrice'
import { useToast } from '../context/ToastContext'
import { Spinner } from '../components/Spinner'
import { Alert } from '../components/Alert'
import { useClientAuth } from '../context/ClientAuthContext'
import { LocationPicker } from './LocationPicker'
import { sendBookingConfirmationEmail, openGmailComposer } from '../utils/emailService'
import { InvoiceData, downloadInvoicePDF } from '../utils/invoiceGenerator'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Badge } from './ui/badge'
import { Input, Textarea, Label } from './ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
} from './ui/drawer'

interface Service {
  id: string;
  name: string;
  price: number;
  offer_price?: number | null;
  discount_percent?: number | null;
}

interface BookingFormProps {
  preselectedServiceId?: string;
  preselectedVehicleType?: string;
  preselectedVehicleModel?: string;
  onSuccess?: () => void;
}

export const BookingForm: React.FC<BookingFormProps> = ({ 
  preselectedServiceId = '', 
  preselectedVehicleType = 'Sedan',
  preselectedVehicleModel = '',
  onSuccess 
}) => {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { user, customer } = useClientAuth()

  // 3-Step Wizard Flow State: 1 = Form, 2 = Payment/QR, 3 = Confirmation & Invoice
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1)

  // Form states
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [vehicleType, setVehicleType] = useState(preselectedVehicleType)
  const [vehicleModel, setVehicleModel] = useState(preselectedVehicleModel)
  const [serviceId, setServiceId] = useState(preselectedServiceId)
  const [bookingDate, setBookingDate] = useState('')
  const [bookingTime, setBookingTime] = useState('09:00 AM')
  const [notes, setNotes] = useState('')
  const [userVehicles, setUserVehicles] = useState<any[]>([])
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('')
  const [address, setAddress] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)

  // Payment & Checkout states
  const [paymentOption, setPaymentOption] = useState<'pay_on_service' | 'full_advance'>('pay_on_service')
  const [utrNumber, setUtrNumber] = useState('')
  const [upiId, setUpiId] = useState('rwash@ybl')
  const [lastConfirmedInvoice, setLastConfirmedInvoice] = useState<InvoiceData | null>(null)

  // Coupon Drawer & Offers state
  const [couponCodeInput, setCouponCodeInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<any | null>(null)
  const [availableCoupons, setAvailableCoupons] = useState<any[]>([])
  const [isCouponsDrawerOpen, setIsCouponsDrawerOpen] = useState(false)
  const [validatingCoupon, setValidatingCoupon] = useState(false)

  // Service list for dropdown
  const [services, setServices] = useState<Service[]>([])
  const [loadingServices, setLoadingServices] = useState(true)

  // Submission & Alert states
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const couponIsActive = (c: any) => {
    const now = Date.now()
    if (c.is_used) return false
    if (c.valid_from && new Date(c.valid_from).getTime() > now) return false
    if (c.valid_until && new Date(c.valid_until).getTime() < now) return false
    if (c.usage_limit != null && (c.usage_count ?? 0) >= c.usage_limit) return false
    return true
  }

  useEffect(() => {
    const fetchBusinessUpiId = async () => {
      try {
        const { data } = await supabase.from('public_settings').select('social_links').eq('id', 1).maybeSingle()
        if (data?.social_links?.upi_id) {
          setUpiId(data.social_links.upi_id)
        }
      } catch (err) {
        console.warn('Fetch upi_id notice:', err)
      }
    }
    fetchBusinessUpiId()
  }, [])

  // Prefill only fields the customer has NOT edited yet — a background profile
  // refresh must never wipe what the user typed into the form.
  const nameTouched = useRef(false)
  const emailTouched = useRef(false)
  const phoneTouched = useRef(false)

  useEffect(() => {
    if (!user) return
    if (!nameTouched.current) setName(customer?.name || user.user_metadata?.full_name || '')
    if (!emailTouched.current) setEmail(user.email || '')
    if (!phoneTouched.current) setPhone(customer?.phone || '')
  }, [user, customer])

  useEffect(() => {
    const fetchUserVehicles = async () => {
      if (!user) return
      try {
        let customerRowId = customer?.id
        if (!customerRowId) {
          const { data: custData } = await supabase
            .from('customers')
            .select('id')
            .eq('profile_id', user.id)
            .maybeSingle()
          if (custData) customerRowId = custData.id
        }

        const queryOr = customerRowId
          ? `customer_id.eq.${user.id},customer_id.eq.${customerRowId}`
          : `customer_id.eq.${user.id}`

        const { data } = await supabase
          .from('vehicles')
          .select('*')
          .or(queryOr)

        if (data && data.length > 0) {
          setUserVehicles(data)
          if (!preselectedVehicleModel) {
            setSelectedVehicleId(data[0].id)
            const carName = [data[0].brand, data[0].model].filter(Boolean).join(' ') || 'Saved Vehicle'
            const plateStr = data[0].vehicle_number ? `(${data[0].vehicle_number})` : ''
            setVehicleModel(`${carName} ${plateStr}`.trim())
            setVehicleType(data[0].vehicle_type || 'Sedan')
          }
        }
      } catch (vErr) {
        console.warn('Fetch vehicles error:', vErr)
      }
    }
    fetchUserVehicles()
  }, [user, customer, preselectedVehicleModel])

  useEffect(() => {
    const fetchCoupons = async () => {
      try {
        const { data } = await supabase
          .from('coupons')
          .select('*')
          .eq('is_used', false)
        if (data) setAvailableCoupons(data.filter(couponIsActive))
      } catch (cErr) {
        console.warn('Fetch coupons notice:', cErr)
      }
    }
    fetchCoupons()
  }, [])

  useEffect(() => {
    const fetchServices = async () => {
      try {
        setLoadingServices(true)
        const { data, error } = await supabase
          .from('services')
          .select('id, name, price, offer_price, discount_percent')
          .order('price', { ascending: true })

        if (error) throw error
        if (data && data.length > 0) {
          setServices(data)
          if (!preselectedServiceId) {
            setServiceId(data[0].id)
          }
        }
      } catch (err) {
        console.error('Fetch services error:', err)
      } finally {
        setLoadingServices(false)
      }
    }

    fetchServices()
  }, [preselectedServiceId])

  const timeSlots = [
    '08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', 
    '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM', 
    '04:00 PM', '05:00 PM', '06:00 PM'
  ]

  const handleApplyCoupon = async (codeToApply?: string) => {
    const targetCode = (codeToApply || couponCodeInput).trim().toUpperCase()
    if (!targetCode) return

    setValidatingCoupon(true)
    try {
      const { data, error } = await supabase
        .from('coupons')
        .select('*')
        .eq('code', targetCode)
        .single()

      if (error || !data) {
        showToast('Invalid or expired coupon code', 'error')
        return
      }

      if (!couponIsActive(data)) {
        showToast('This coupon is expired or has reached its usage limit', 'warning')
        return
      }

      if (data.customer_id && data.customer_id !== customer?.id) {
        showToast('This coupon is not valid for your account', 'warning')
        return
      }

      const selectedForCoupon = services.find(s => s.id === serviceId)
      const orderAmount = selectedForCoupon ? getServicePricing(selectedForCoupon).finalPrice : 0
      if (data.min_order_amount && orderAmount < Number(data.min_order_amount)) {
        showToast(`This coupon requires a minimum order of ₹${data.min_order_amount}`, 'warning')
        return
      }

      setAppliedCoupon(data)
      showToast(`🎟️ Coupon '${data.code}' applied! Saved ₹${data.discount_amount}`, 'success')
      setIsCouponsDrawerOpen(false)
    } catch (err: any) {
      showToast('Coupon validation error: ' + err.message, 'error')
    } finally {
      setValidatingCoupon(false)
    }
  }

  const handleGoToStep2 = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!user) {
      showToast('Please login to create a booking', 'warning')
      navigate('/login')
      return
    }

    if (!serviceId) {
      setErrorMsg('Please select a wash service package.')
      return
    }

    if (!bookingDate) {
      setErrorMsg('Please select a preferred date.')
      return
    }

    if (!vehicleModel) {
      setErrorMsg('Please select or enter your vehicle model.')
      return
    }

    const bookingPhone = phone || customer?.phone || ''
    if (bookingPhone.replace(/\D/g, '').length < 10) {
      setErrorMsg('Please enter a valid 10-digit phone number.')
      return
    }

    if (!address.trim()) {
      setErrorMsg('Please add your doorstep address or pin a location.')
      return
    }

    setCurrentStep(2)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleFinalConfirmBooking = async () => {
    if (!user) {
      showToast('Please sign in to continue', 'warning')
      return
    }
    try {
      setSubmitting(true)

      let customerId = customer?.id

      if (!customerId) {
        const { data: existingCust } = await supabase
          .from('customers')
          .select('id')
          .eq('profile_id', user.id)
          .maybeSingle()

        if (existingCust) {
          customerId = existingCust.id
        }
      }

      if (!customerId) {
        const { data: newCust, error: customerError } = await supabase
          .from('customers')
          .insert({
            profile_id: user.id,
            name: customer?.name || name || 'Customer User',
            email: user.email?.toLowerCase(),
            phone: customer?.phone || phone || null,
            first_login_source: 'website',
          })
          .select('id')
          .single()

        if (customerError) throw customerError
        customerId = newCust.id
      }

      const selectedServiceObj = services.find(s => s.id === serviceId)
      const selectedPricing = getServicePricing(selectedServiceObj ?? { price: 0 })
      const basePrice = selectedPricing.finalPrice
      const serviceDiscountAmount = selectedPricing.savings
      const discountAmt = appliedCoupon ? appliedCoupon.discount_amount : 0
      const totalDiscountAmount = serviceDiscountAmount + discountAmt
      const finalTotalPrice = Math.max(0, basePrice - discountAmt)
      const advanceAmount = paymentOption === 'pay_on_service' ? Math.min(99, finalTotalPrice) : finalTotalPrice
      const doorstepDueAmount = paymentOption === 'pay_on_service' ? Math.max(0, finalTotalPrice - advanceAmount) : 0

      if (advanceAmount > 0 && utrNumber.trim().length < 6) {
        showToast('Enter the UPI UTR / reference number to confirm your payment', 'warning')
        setSubmitting(false)
        return
      }

      const paymentSummaryNotes = `[Payment Mode: ${paymentOption === 'pay_on_service' ? 'Pay on Service (₹99 Token Advance)' : '100% Full Advance'} | UTR Declared: ${utrNumber.trim() || 'N/A'} | Amount Declared: ₹${advanceAmount} (verification pending) | Due at Doorstep: ₹${doorstepDueAmount}] ${notes ? ' - ' + notes : ''}`
      const vehicleDesc = `${vehicleModel} (${vehicleType})`

      // Unique BK-XXXXXXXX ref — Cashfree orders look bookings up by client_id.
      const makeClientRef = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
        const bytes = new Uint8Array(8)
        crypto.getRandomValues(bytes)
        return `BK-${Array.from(bytes).map((b) => chars[b % chars.length]).join('')}`
      }
      let clientRef = makeClientRef()
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data: clash } = await supabase
          .from('bookings')
          .select('id')
          .eq('client_id', clientRef)
          .maybeSingle()
        if (!clash) break
        clientRef = makeClientRef()
      }

      const { data: insertedBooking, error: bookingError } = await supabase
        .from('bookings')
        .insert([
          {
            customer_id: customerId,
            client_id: clientRef,
            vehicle_type: vehicleDesc,
            service_id: serviceId,
            booking_date: bookingDate,
            booking_time: bookingTime,
            status: 'Pending',
            booking_source: 'website',
            notes: paymentSummaryNotes,
            coupon_code: appliedCoupon ? appliedCoupon.code : null,
            discount_amount: totalDiscountAmount,
            price_breakdown: {
              list_price: selectedPricing.originalPrice,
              service_discount_percent: selectedPricing.discountPercent,
              service_discount_amount: serviceDiscountAmount,
              coupon_discount_amount: discountAmt,
              total_discount: totalDiscountAmount,
              total: finalTotalPrice,
            },
            address: address || null,
            latitude: latitude || null,
            longitude: longitude || null
          },
        ])
        .select('id')
        .single()

      if (bookingError) throw bookingError

      // Confirmation push to the customer's web + Android devices.
      if (insertedBooking?.id) {
        supabase.functions.invoke('booking-notify', {
          body: { bookingId: insertedBooking.id, kind: 'created' },
        }).catch(() => {})
      }

      const bookingIdStr = insertedBooking?.id ? `RW-${insertedBooking.id.slice(0, 6).toUpperCase()}` : `RW-${Math.floor(100000 + Math.random() * 900000)}`
      const userEmail = user.email || 'customer@example.com'

      const invoiceData: InvoiceData = {
        invoiceNumber: `INV-${Math.floor(100000 + Math.random() * 900000)}`,
        bookingId: bookingIdStr,
        customerName: name || customer?.name || 'Customer User',
        customerEmail: userEmail,
        customerPhone: phone || customer?.phone || undefined,
        customerAddress: address || 'Doorstep Location',
        vehicleInfo: vehicleDesc,
        serviceName: selectedServiceObj?.name || 'Detailing Wash Pack',
        servicePrice: selectedPricing.originalPrice,
        discountAmount: totalDiscountAmount,
        couponCode: appliedCoupon ? appliedCoupon.code : undefined,
        bookingDate,
        bookingTime,
        status: 'Slot Reserved – Payment Verification Pending',
        createdAt: new Date().toISOString(),
        paymentMode: paymentOption === 'pay_on_service' ? 'Pay on Service (₹99 Token – UTR declared)' : '100% UPI Payment (UTR declared)',
        paidAmount: advanceAmount,
        dueAtDoorstep: doorstepDueAmount,
        utrNumber: utrNumber || undefined
      }

      if (appliedCoupon) {
        // The database consumes the coupon atomically when the booking is inserted.
        console.info('Coupon applied:', appliedCoupon.code)
      }

      // Send Email Invoice
      try {
        await sendBookingConfirmationEmail(invoiceData)
      } catch (eErr) {
        console.warn('Email notice:', eErr)
      }

      // Trigger PDF Invoice Download
      try {
        downloadInvoicePDF(invoiceData)
      } catch (pdfErr) {
        console.warn('PDF notice:', pdfErr)
      }

      setLastConfirmedInvoice(invoiceData)
      setCurrentStep(3)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      showToast('🎉 Slot reserved! Payment verification pending. Invoice generated.', 'success')

      if (onSuccess) onSuccess()
    } catch (err: any) {
      showToast('Booking failed: ' + (err.message || 'Please check input details'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  if (!user) {
    return (
      <Card className="elev-lg relative overflow-hidden p-8 text-center md:p-10">
        <div
          className="absolute inset-x-0 top-0 h-1.5"
          style={{
            background:
              'linear-gradient(90deg, var(--theme-p, #1E293B), var(--theme-accent, #475569), var(--theme-btn, #1E293B))',
          }}
        />

        <span
          className="relative mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{ backgroundColor: 'var(--theme-p, #1E293B)' }}
        >
          <Lock className="h-6 w-6 text-white" />
        </span>

        <div className="relative mx-auto max-w-sm space-y-2">
          <h3 className="text-lg font-black tracking-tight text-[var(--theme-text,#0F172A)]">
            Login required to book
          </h3>
          <p className="text-xs font-medium leading-relaxed text-[var(--theme-text2,#334155)]">
            Sign in to schedule your detailing wash. Logging in lets you save vehicles, track
            progress live, and view offers.
          </p>
        </div>

        <div className="relative mx-auto mt-6 flex max-w-xs flex-col justify-center gap-3 sm:flex-row">
          <Link
            to="/login"
            className="inline-flex h-11 flex-grow items-center justify-center rounded-xl bg-[var(--theme-btn,#1E293B)] px-4 text-xs font-extrabold uppercase tracking-wider text-[var(--theme-btn-text,#fff)] transition-all duration-200 hover:bg-[var(--theme-btn-hover,#334155)] active:scale-[0.985]"
          >
            Sign In
          </Link>
          <Link
            to="/signup"
            className="inline-flex h-11 flex-grow items-center justify-center rounded-xl border border-[var(--theme-border,#E2E8F0)] px-4 text-xs font-extrabold uppercase tracking-wider text-[var(--theme-text,#0F172A)] transition-all duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] active:scale-[0.985]"
          >
            Create Account
          </Link>
        </div>
      </Card>
    )
  }

  const selectedServiceObj = services.find((s) => s.id === serviceId)
  const selectedPricing = getServicePricing(selectedServiceObj ?? { price: 0 })
  const basePrice = selectedPricing.finalPrice
  const serviceDiscountAmount = selectedPricing.savings
  const discountAmt = appliedCoupon ? appliedCoupon.discount_amount : 0
  const finalTotalPrice = Math.max(0, basePrice - discountAmt)
  const advanceAmount =
    paymentOption === 'pay_on_service' ? Math.min(99, finalTotalPrice) : finalTotalPrice
  const doorstepDueAmount =
    paymentOption === 'pay_on_service' ? Math.max(0, finalTotalPrice - advanceAmount) : 0
  const dynamicUpiUrl = `upi://pay?pa=${upiId}&pn=RWash%20Auto%20Detailing&am=${advanceAmount}&cu=INR`

  const sectionTitle =
    'text-[10px] font-black uppercase tracking-[0.18em] text-[var(--theme-text2,#334155)]'
  const divider = 'border-t border-[var(--theme-border,#E2E8F0)] pt-5'
  const fieldSurface =
    'w-full rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] px-4 py-3 text-xs font-semibold text-[var(--theme-text,#0F172A)] transition-all duration-200 outline-none focus:border-[var(--theme-p,#1E293B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)]'

  const vehicleCategories = [
    { value: 'Hatchback', label: 'Hatchback (Swift, i20, Polo)' },
    { value: 'Sedan', label: 'Sedan (City, Verna, Ciaz)' },
    { value: 'Compact SUV', label: 'Compact SUV (Brezza, Nexon, Creta)' },
    { value: 'Luxury SUV', label: 'Luxury SUV / 7-Seater (Fortuner, Endeavour)' },
    { value: 'Bike/Scooter', label: 'Bike / Superbike' },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-6 text-left">
      {/* ── STEP PROGRESS ───────────────────────────────────────────────── */}
      <Card className="elev-sm p-4 md:p-5">
        <div className="grid grid-cols-3 gap-1 text-center sm:gap-2">
          {[
            { n: 1, label: 'Appointment' },
            { n: 2, label: 'Payment' },
            { n: 3, label: 'Tax Invoice' },
          ].map((step) => {
            const done = currentStep > step.n
            const active = currentStep === step.n
            return (
              <div key={step.n} className="flex flex-col items-center gap-1.5">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-black transition-all duration-300 ${
                    active
                      ? 'bg-[var(--theme-btn,#1E293B)] text-[var(--theme-btn-text,#fff)] ring-4 ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_20%,transparent)]'
                      : done
                        ? 'bg-emerald-500 text-white'
                        : 'bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] text-[var(--theme-text2,#334155)]'
                  }`}
                >
                  {done ? <Check className="h-4 w-4 stroke-[3]" /> : step.n}
                </span>
                <span
                  className={`text-[10px] font-black uppercase tracking-wider transition-colors duration-300 md:text-xs ${
                    currentStep >= step.n
                      ? 'text-[var(--theme-p,#1E293B)]'
                      : 'text-[var(--theme-text2,#334155)]'
                  }`}
                >
                  {step.n}. {step.label}
                </span>
              </div>
            )
          })}
        </div>
      </Card>

      {errorMsg && <Alert type="error" message={errorMsg} onClose={() => setErrorMsg(null)} />}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentStep}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* ── STEP 1: APPOINTMENT ─────────────────────────────────────── */}
          {currentStep === 1 && (
            <form onSubmit={handleGoToStep2} className="space-y-6">
              <Card className="elev-md space-y-6 p-6 md:p-8">
                <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-3">
                  <h2 className="text-base font-extrabold text-[var(--theme-text,#0F172A)] md:text-lg">
                    Enter wash appointment details
                  </h2>
                  <Badge tone="accent">Step 1 of 3</Badge>
                </div>

                {/* Customer information */}
                <div className="space-y-4">
                  <h3 className={sectionTitle}>Customer information</h3>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <Label htmlFor="booking-name">Full Name</Label>
                      <Input
                        id="booking-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => {
                          nameTouched.current = true
                          setName(e.target.value)
                        }}
                        placeholder="e.g. Rahul Sharma"
                      />
                    </div>

                    <div>
                      <Label htmlFor="booking-email">Email Address</Label>
                      <Input
                        id="booking-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => {
                          emailTouched.current = true
                          setEmail(e.target.value)
                        }}
                        placeholder="rahul@example.com"
                      />
                    </div>

                    <div>
                      <Label htmlFor="booking-phone">Phone Number</Label>
                      <Input
                        id="booking-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          phoneTouched.current = true
                          setPhone(e.target.value)
                        }}
                        placeholder="+91 98765 43210"
                      />
                    </div>
                  </div>
                </div>

                {/* Vehicle picker */}
                <div className={`space-y-4 ${divider}`}>
                  <div className="flex items-center justify-between">
                    <h3 className={sectionTitle}>My vehicle profile</h3>
                    {userVehicles.length > 0 && (
                      <Badge tone="neutral">{userVehicles.length} in my garage</Badge>
                    )}
                  </div>

                  {userVehicles.length > 0 ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                        {userVehicles.map((v) => {
                          const isSelected = selectedVehicleId === v.id
                          const carName =
                            [v.brand, v.model].filter(Boolean).join(' ') || 'Saved Vehicle'
                          const plateStr = v.vehicle_number ? v.vehicle_number : 'No Plate'

                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVehicleId(v.id)
                                setVehicleModel(`${carName} (${plateStr})`)
                                setVehicleType(v.vehicle_type || 'Sedan')
                              }}
                              className={`rounded-2xl border p-4 text-left transition-all duration-200 ${
                                isSelected
                                  ? 'border-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] ring-2 ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_25%,transparent)]'
                                  : 'border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)]'
                              }`}
                            >
                              <div className="mb-2 flex items-center justify-between">
                                <span className="rounded-full bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                                  {v.vehicle_type || 'Car'}
                                </span>
                                {isSelected && (
                                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--theme-btn,#1E293B)] text-xs font-black text-[var(--theme-btn-text,#fff)]">
                                    ✓
                                  </span>
                                )}
                              </div>
                              <div>
                                <h4 className="text-sm font-extrabold text-[var(--theme-text,#0F172A)]">
                                  {carName}
                                </h4>
                                <p className="mt-0.5 font-mono text-[10px] font-bold text-[var(--theme-text2,#334155)]">
                                  {plateStr}
                                </p>
                              </div>
                            </button>
                          )
                        })}

                        {/* Other / new car */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVehicleId('other')
                            setVehicleModel('')
                          }}
                          className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed p-4 text-left transition-all duration-200 ${
                            selectedVehicleId === 'other'
                              ? 'border-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] ring-2 ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_25%,transparent)]'
                              : 'border-[var(--theme-border,#E2E8F0)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)]'
                          }`}
                        >
                          <Plus className="h-5 w-5 text-[var(--theme-p,#1E293B)]" />
                          <span className="text-xs font-black text-[var(--theme-text,#0F172A)]">
                            Other / New Car
                          </span>
                        </button>
                      </div>

                      {selectedVehicleId === 'other' && (
                        <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
                          <div>
                            <Label>Vehicle Category</Label>
                            <Select value={vehicleType} onValueChange={setVehicleType}>
                              <SelectTrigger aria-label="Vehicle category">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {vehicleCategories.map((c) => (
                                  <SelectItem key={c.value} value={c.value}>
                                    {c.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <Label htmlFor="booking-vehicle-model">
                              Vehicle Model & Registration No.
                            </Label>
                            <Input
                              id="booking-vehicle-model"
                              type="text"
                              required
                              value={vehicleModel}
                              onChange={(e) => setVehicleModel(e.target.value)}
                              placeholder="e.g. Maruti Brezza (HR26 RE 3456)"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div>
                        <Label>Vehicle Category</Label>
                        <Select value={vehicleType} onValueChange={setVehicleType}>
                          <SelectTrigger aria-label="Vehicle category">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {vehicleCategories.map((c) => (
                              <SelectItem key={c.value} value={c.value}>
                                {c.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <Label htmlFor="booking-vehicle-model-2">
                          Vehicle Model & Registration No.
                        </Label>
                        <Input
                          id="booking-vehicle-model-2"
                          type="text"
                          required
                          value={vehicleModel}
                          onChange={(e) => setVehicleModel(e.target.value)}
                          placeholder="e.g. Hyundai Creta (DL 01 AB 1234)"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Package */}
                <div className={`space-y-4 ${divider}`}>
                  <Label>Wash service package</Label>
                  {loadingServices ? (
                    <div className="flex justify-center py-4">
                      <Spinner size="small" />
                    </div>
                  ) : (
                    <Select value={serviceId} onValueChange={setServiceId}>
                      <SelectTrigger aria-label="Wash service package">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {services.map((srv) => {
                          const pricing = getServicePricing(srv)
                          return (
                            <SelectItem key={srv.id} value={srv.id}>
                              {srv.name} — ₹{formatServicePrice(pricing.finalPrice)}
                              {pricing.hasDiscount ? ` (${pricing.discountPercent}% off)` : ''}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Date & time */}
                <div className={`space-y-4 ${divider}`}>
                  <h3 className={sectionTitle}>Preferred date & time slot</h3>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <Label htmlFor="booking-date">Preferred Date</Label>
                      <input
                        id="booking-date"
                        type="date"
                        required
                        min={new Date().toISOString().split('T')[0]}
                        value={bookingDate}
                        onChange={(e) => setBookingDate(e.target.value)}
                        className={fieldSurface}
                      />
                    </div>

                    <div>
                      <Label>Time Slot</Label>
                      <Select value={bookingTime} onValueChange={setBookingTime}>
                        <SelectTrigger aria-label="Time slot">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {timeSlots.map((ts) => (
                            <SelectItem key={ts} value={ts}>
                              {ts}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Location */}
                <div className={`space-y-4 ${divider}`}>
                  <LocationPicker
                    address={address}
                    setAddress={setAddress}
                    latitude={latitude}
                    setLatitude={setLatitude}
                    longitude={longitude}
                    setLongitude={setLongitude}
                  />
                </div>

                {/* Coupon */}
                <div className={`space-y-3 ${divider}`}>
                  <div className="flex items-center justify-between gap-3">
                    <Label className="mb-0">Apply coupon offer</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsCouponsDrawerOpen(true)}
                    >
                      View Offers ({availableCoupons.length})
                    </Button>
                  </div>

                  {appliedCoupon ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                      <div>
                        <span className="block text-xs font-black uppercase tracking-wider text-emerald-700">
                          Coupon '{appliedCoupon.code}' applied
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--theme-text2,#334155)]">
                          Flat ₹{appliedCoupon.discount_amount} discount applied
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-rose-600"
                        onClick={() => setAppliedCoupon(null)}
                      >
                        Remove
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        value={couponCodeInput}
                        onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                        placeholder="Enter coupon code (e.g. RWASH50)"
                        aria-label="Coupon code"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        isLoading={validatingCoupon}
                        disabled={!couponCodeInput}
                        onClick={() => handleApplyCoupon()}
                      >
                        Apply
                      </Button>
                    </div>
                  )}
                </div>

                {/* Notes */}
                <div className={`space-y-4 ${divider}`}>
                  <Label htmlFor="booking-notes">Special instructions</Label>
                  <Textarea
                    id="booking-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Let us know about pet hair removal, stain spots or specific instructions..."
                  />
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={loadingServices}>
                  Continue to Payment (Step 2)
                </Button>
              </Card>
            </form>
          )}

          {/* ── STEP 2: PAYMENT ─────────────────────────────────────────── */}
          {currentStep === 2 && (
            <div className="space-y-6">
              <Card className="elev-md space-y-6 p-6 md:p-8">
                <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-4">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCurrentStep(1)}>
                    Back to Step 1
                  </Button>
                  <Badge tone="accent">Step 2 of 3</Badge>
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {/* Summary + payment mode */}
                  <div className="space-y-4">
                    <div className="space-y-3 rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)] p-5">
                      <div className="flex items-center justify-between">
                        <span className={sectionTitle}>Appointment summary</span>
                        <Badge tone="success">Slot reserved</Badge>
                      </div>

                      <dl className="space-y-2 border-t border-[var(--theme-border,#E2E8F0)] pt-3 text-xs font-semibold text-[var(--theme-text2,#334155)]">
                        <div className="flex items-center justify-between gap-3">
                          <dt>Package</dt>
                          <dd className="truncate font-extrabold text-[var(--theme-text,#0F172A)]">
                            {selectedServiceObj?.name}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <dt>Vehicle</dt>
                          <dd className="truncate font-extrabold text-[var(--theme-text,#0F172A)]">
                            {vehicleModel}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <dt>Date & slot</dt>
                          <dd className="font-bold text-[var(--theme-text,#0F172A)]">
                            {bookingDate} @ {bookingTime}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <dt>Client</dt>
                          <dd className="truncate font-bold text-[var(--theme-text,#0F172A)]">
                            {name || customer?.name} ({phone || 'N/A'})
                          </dd>
                        </div>
                        <div className="border-t border-[var(--theme-border,#E2E8F0)] pt-2">
                          <dt className="block text-[10px] font-bold uppercase">Doorstep address</dt>
                          <dd className="block truncate text-xs text-[var(--theme-text,#0F172A)]">
                            {address || 'Specified doorstep location'}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="space-y-2">
                      <h3 className={sectionTitle}>Choose payment method</h3>
                      <div className="grid grid-cols-1 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setPaymentOption('pay_on_service')}
                          className={`rounded-2xl border p-4 text-left transition-all duration-200 ${
                            paymentOption === 'pay_on_service'
                              ? 'border-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] ring-2 ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_25%,transparent)]'
                              : 'border-[var(--theme-border,#E2E8F0)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)]'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between">
                            <span className="rounded-full bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_14%,transparent)] px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                              Pay on service + token
                            </span>
                            {paymentOption === 'pay_on_service' && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--theme-btn,#1E293B)] text-xs font-black text-[var(--theme-btn-text,#fff)]">
                                ✓
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs font-extrabold text-[var(--theme-text,#0F172A)]">
                            Pay ₹99 token today
                          </h4>
                          <p className="mt-0.5 text-[10px] font-medium leading-snug text-[var(--theme-text2,#334155)]">
                            Pay ₹99 now, the remaining ₹{doorstepDueAmount} at the doorstep.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPaymentOption('full_advance')}
                          className={`rounded-2xl border p-4 text-left transition-all duration-200 ${
                            paymentOption === 'full_advance'
                              ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/25'
                              : 'border-[var(--theme-border,#E2E8F0)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)]'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between">
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-700">
                              100% full payment
                            </span>
                            {paymentOption === 'full_advance' && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-xs font-black text-white">
                                ✓
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs font-extrabold text-[var(--theme-text,#0F172A)]">
                            Full online payment (₹{finalTotalPrice})
                          </h4>
                          <p className="mt-0.5 text-[10px] font-medium leading-snug text-[var(--theme-text2,#334155)]">
                            Pay ₹{finalTotalPrice} now via UPI. Nothing due at the doorstep.
                          </p>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* UPI panel */}
                  <div className="space-y-4">
                    <div className="space-y-4 rounded-3xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_5%,transparent)] p-5 text-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                        Scan & pay via any UPI app
                      </span>

                      {/* Payment details stay local — no third-party QR service is
                          used, so no payment context is leaked to external APIs. */}
                      <div className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--theme-p,#1E293B)] bg-[var(--theme-card,#fff)] p-4">
                        <QrCode className="h-6 w-6 text-[var(--theme-p,#1E293B)]" />
                        <span className="text-center text-[9px] font-black uppercase tracking-wider text-[var(--theme-text,#0F172A)]">
                          Pay via any UPI app
                        </span>
                        <span className="text-xs font-black text-[var(--theme-text,#0F172A)]">
                          ₹{advanceAmount.toFixed(2)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(upiId)
                              showToast('UPI ID copied to clipboard', 'success')
                            } catch {
                              showToast(`UPI ID: ${upiId}`, 'warning')
                            }
                          }}
                        >
                          Copy UPI ID: {upiId}
                        </Button>
                      </div>

                      <div className="w-full space-y-2 text-left">
                        <div className="space-y-1 rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] p-3.5 text-xs">
                          <div className="flex justify-between font-semibold text-[var(--theme-text2,#334155)]">
                            <span>Package cost</span>
                            <span>₹{selectedPricing.originalPrice.toFixed(2)}</span>
                          </div>
                          {serviceDiscountAmount > 0 && (
                            <div className="flex justify-between font-extrabold text-emerald-700">
                              <span>Service offer ({selectedPricing.discountPercent}%)</span>
                              <span>-₹{serviceDiscountAmount.toFixed(2)}</span>
                            </div>
                          )}
                          {appliedCoupon && (
                            <div className="flex justify-between font-extrabold text-emerald-700">
                              <span>Coupon ({appliedCoupon.code})</span>
                              <span>-₹{discountAmt.toFixed(2)}</span>
                            </div>
                          )}
                          <div className="flex justify-between border-t border-[var(--theme-border,#E2E8F0)] pt-1.5 font-black text-[var(--theme-p,#1E293B)]">
                            <span>Pay today (UPI)</span>
                            <span className="text-sm font-black">₹{advanceAmount.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-[11px] font-bold text-[var(--theme-text2,#334155)]">
                            <span>Due at doorstep</span>
                            <span>₹{doorstepDueAmount.toFixed(2)}</span>
                          </div>
                        </div>

                        <a
                          href={dynamicUpiUrl}
                          className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[var(--theme-btn,#1E293B)] px-4 text-xs font-extrabold uppercase tracking-wider text-[var(--theme-btn-text,#fff)] transition-all duration-200 hover:bg-[var(--theme-btn-hover,#334155)] active:scale-[0.985]"
                        >
                          Open UPI app (₹{advanceAmount})
                        </a>
                      </div>
                    </div>

                    <div>
                      <Label htmlFor="booking-utr">UPI UTR / reference number</Label>
                      <Input
                        id="booking-utr"
                        type="text"
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value)}
                        placeholder="Min 6 characters, optional until verification"
                      />
                    </div>

                    <Button
                      type="button"
                      size="lg"
                      className="w-full"
                      isLoading={submitting}
                      onClick={handleFinalConfirmBooking}
                    >
                      Confirm Appointment & Reserve Slot
                    </Button>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* ── STEP 3: CONFIRMATION ────────────────────────────────────── */}
          {currentStep === 3 && lastConfirmedInvoice && (
            <Card className="elev-lg space-y-6 p-8 text-center">
              <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
                <CheckCircle2 className="h-10 w-10 stroke-[2.5]" />
              </span>

              <div className="space-y-2 text-center">
                <Badge tone="success">Booking #{lastConfirmedInvoice.bookingId}</Badge>
                <h2 className="pt-2 text-2xl font-extrabold tracking-tight text-[var(--theme-text,#0F172A)] md:text-3xl">
                  Appointment reserved successfully
                </h2>
                <p className="mx-auto max-w-md text-xs text-[var(--theme-text2,#334155)] md:text-sm">
                  Your doorstep detailing slot is locked in. Your official tax invoice PDF has been
                  generated and emailed to <strong>{lastConfirmedInvoice.customerEmail}</strong>.
                </p>
              </div>

              <div className="mx-auto max-w-lg space-y-3 rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_5%,transparent)] p-5 text-left text-xs">
                <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--theme-text,#0F172A)]">
                    Service summary
                  </span>
                  <span className="font-bold text-[var(--theme-p,#1E293B)]">
                    {lastConfirmedInvoice.invoiceNumber}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 font-semibold text-[var(--theme-text2,#334155)]">
                  <div>
                    Package
                    <strong className="block text-[var(--theme-text,#0F172A)]">
                      {lastConfirmedInvoice.serviceName}
                    </strong>
                  </div>
                  <div>
                    Vehicle
                    <strong className="block text-[var(--theme-text,#0F172A)]">
                      {lastConfirmedInvoice.vehicleInfo}
                    </strong>
                  </div>
                  <div>
                    Date & slot
                    <strong className="block text-[var(--theme-text,#0F172A)]">
                      {lastConfirmedInvoice.bookingDate} ({lastConfirmedInvoice.bookingTime})
                    </strong>
                  </div>
                  <div>
                    Location
                    <strong className="block truncate text-[var(--theme-text,#0F172A)]">
                      {lastConfirmedInvoice.customerAddress}
                    </strong>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[var(--theme-border,#E2E8F0)] pt-3">
                  <div className="flex justify-between text-[var(--theme-text2,#334155)]">
                    <span>Total package price</span>
                    <span>₹{lastConfirmedInvoice.servicePrice}</span>
                  </div>
                  {lastConfirmedInvoice.discountAmount ? (
                    <div className="flex justify-between font-bold text-emerald-700">
                      <span>
                        Total savings{lastConfirmedInvoice.couponCode ? ` (incl. ${lastConfirmedInvoice.couponCode})` : ''}
                      </span>
                      <span>-₹{lastConfirmedInvoice.discountAmount}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between border-t border-[var(--theme-border,#E2E8F0)] pt-1 text-sm font-black text-[var(--theme-p,#1E293B)]">
                    <span>Paid today (UPI token)</span>
                    <span>₹{lastConfirmedInvoice.paidAmount}</span>
                  </div>
                  <div className="flex justify-between font-bold text-[var(--theme-text2,#334155)]">
                    <span>Balance due at doorstep</span>
                    <span>₹{lastConfirmedInvoice.dueAtDoorstep}</span>
                  </div>
                  {lastConfirmedInvoice.utrNumber && (
                    <div className="pt-1 text-[10px] font-medium text-[var(--theme-text2,#334155)]">
                      UPI UTR / ref no:{' '}
                      <strong className="text-[var(--theme-text,#0F172A)]">
                        {lastConfirmedInvoice.utrNumber}
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              <div className="mx-auto flex max-w-lg flex-col justify-center gap-3 pt-2 sm:flex-row">
                <Button
                  type="button"
                  className="flex-1"
                  onClick={() => downloadInvoicePDF(lastConfirmedInvoice)}
                >
                  Download PDF Tax Invoice
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => openGmailComposer(lastConfirmedInvoice)}
                >
                  Send to my Gmail
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="flex-1"
                  onClick={() => navigate('/dashboard/bookings')}
                >
                  Go to Dashboard
                </Button>
              </div>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>

      {/* ── OFFERS DRAWER ────────────────────────────────────────────────── */}
      <Drawer open={isCouponsDrawerOpen} onOpenChange={setIsCouponsDrawerOpen} direction="bottom">
        <DrawerPortal>
          <DrawerOverlay />
          <DrawerContent className="inset-x-0 bottom-0 max-h-[80vh] rounded-t-3xl">
            <div className="border-b border-[var(--theme-border,#E2E8F0)] p-5">
              <DrawerTitle className="text-base font-extrabold text-[var(--theme-text,#0F172A)]">
                Exclusive detailing offers
              </DrawerTitle>
              <DrawerDescription className="mt-1 text-xs text-[var(--theme-text2,#334155)]">
                Apply an active coupon to this booking in one tap.
              </DrawerDescription>
            </div>

            <div className="space-y-3 overflow-y-auto p-5 text-left">
              {availableCoupons.length === 0 ? (
                <p className="py-4 text-center text-xs text-[var(--theme-text2,#334155)]">
                  No active offer coupons available right now.
                </p>
              ) : (
                availableCoupons.map((cp) => (
                  <div
                    key={cp.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)] p-4"
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-black uppercase tracking-wider text-[var(--theme-text,#0F172A)]">
                        {cp.code}
                      </span>
                      <span className="text-[11px] font-extrabold text-emerald-700">
                        Flat ₹{cp.discount_amount} off
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleApplyCoupon(cp.code)}
                    >
                      1-Click Apply
                    </Button>
                  </div>
                ))
              )}
            </div>
          </DrawerContent>
        </DrawerPortal>
      </Drawer>
    </div>
  )
}
