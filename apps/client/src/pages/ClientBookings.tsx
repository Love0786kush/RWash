// Booking history — a filterable ledger of every appointment.
//
// The filter row is an Animate UI Tabs set, so switching a view slides the
// indicator instead of snapping. Cards use the shared kit and the runtime
// theme tokens (no hard-coded slate/amber palette).

import React, { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Star } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useClientAuth } from '../context/ClientAuthContext'
import { SkeletonLoader } from '../components/Spinner'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import type { Booking } from '../types'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Textarea, Label } from '../components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'

type StatusFilter = 'All' | 'Pending' | 'Confirmed' | 'Assigned' | 'Completed' | 'Cancelled'

const FILTERS: StatusFilter[] = ['All', 'Pending', 'Confirmed', 'Assigned', 'Completed', 'Cancelled']

const STATUS_TONE: Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  Pending: 'warning',
  Confirmed: 'accent',
  Assigned: 'accent',
  Completed: 'success',
  Cancelled: 'neutral',
}

const listPriceOf = (booking: Booking) =>
  Number(booking.price_breakdown?.list_price ?? booking.services?.price ?? 0)
const finalPriceOf = (booking: Booking) =>
  Number(booking.price_breakdown?.total ?? Math.max(0, listPriceOf(booking) - Number(booking.discount_amount || 0)))

export const ClientBookings: React.FC = () => {
  const { user } = useClientAuth()
  const { showToast } = useToast()
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null)
  const [filter, setFilter] = useState<StatusFilter>('All')

  // Review modal state
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)

  // Cancel dialog state
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null)
  const [cancelling, setCancelling] = useState(false)

  const fetchBookings = async (isActive: () => boolean = () => true) => {
    if (!user) return
    try {
      setLoading(true)

      const { data: custData } = await supabase
        .from('customers')
        .select('id')
        .or(`profile_id.eq.${user.id},id.eq.${user.id}${user.phone ? `,phone.eq.${user.phone}` : ''}`)
        .maybeSingle()

      if (!isActive()) return

      if (!custData) {
        setCustomerId(null)
        setBookings([])
        return
      }

      setCustomerId(custData.id)

      const { data, error } = await supabase
        .from('bookings')
        .select(`
          id,
          booking_date,
          booking_time,
          status,
          vehicle_type,
          notes,
          coupon_code,
          discount_amount,
          price_breakdown,
          address,
          latitude,
          longitude,
          services!bookings_service_id_fk (
            id,
            name,
            price,
            description
          )
        `)
        .eq('customer_id', custData.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      if (!isActive()) return
      setBookings((data as any[]) || [])
    } catch (err: any) {
      if (!isActive()) return
      console.error('Client bookings fetch error:', err)
      showToast('Error loading bookings: ' + err.message, 'error')
    } finally {
      if (isActive()) setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchBookings(() => active)
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    if (!customerId) return

    let active = true
    let refetchTimer: ReturnType<typeof setTimeout> | null = null
    const filter = `customer_id=eq.${customerId}`

    // Coalesce bursts of realtime events into a single debounced refetch
    const scheduleRefetch = () => {
      if (!active || refetchTimer) return
      refetchTimer = setTimeout(() => {
        refetchTimer = null
        if (active) fetchBookings()
      }, 300)
    }

    const channel = supabase
      .channel('client-bookings-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bookings', filter }, scheduleRefetch)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings', filter }, scheduleRefetch)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'bookings', filter }, scheduleRefetch)
      .subscribe()

    return () => {
      active = false
      if (refetchTimer) {
        clearTimeout(refetchTimer)
        refetchTimer = null
      }
      supabase.removeChannel(channel)
    }
  }, [customerId])

  const triggerCancel = (b: Booking) => {
    setCancelTarget(b)
  }

  const confirmCancel = async () => {
    if (!cancelTarget || cancelling) return
    try {
      setCancelling(true)
      const { error } = await supabase
        .from('bookings')
        .update({ status: 'Cancelled' })
        .eq('id', cancelTarget.id)

      if (error) throw error
      showToast('Booking cancelled successfully', 'info')
      setCancelTarget(null)
      fetchBookings()
    } catch (err: any) {
      showToast('Failed to cancel: ' + err.message, 'error')
    } finally {
      setCancelling(false)
    }
  }

  const openReviewModal = (b: Booking) => {
    setReviewBooking(b)
    setRating(5)
    setComment('')
  }

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reviewBooking || !user) return
    const serviceId = reviewBooking.services?.id
    if (!serviceId) {
      showToast('This booking has no service to review.', 'warning')
      return
    }

    try {
      setSubmittingReview(true)
      const { data: custData, error: custError } = await supabase
        .from('customers')
        .select('id')
        .eq('profile_id', user.id)
        .single()

      if (custError || !custData) {
        showToast('Could not verify your customer profile. Please log in again.', 'error')
        return
      }

      // Guard against duplicate reviews for the same booking
      const { data: existingReview, error: existingError } = await supabase
        .from('reviews')
        .select('id')
        .eq('booking_id', reviewBooking.id)
        .eq('customer_id', custData.id)
        .maybeSingle()

      if (existingError) throw existingError
      if (existingReview) {
        showToast('You have already reviewed this booking.', 'warning')
        return
      }

      const { error } = await supabase
        .from('reviews')
        .insert({
          booking_id: reviewBooking.id,
          customer_id: custData.id,
          service_id: serviceId,
          rating,
          comment
        })

      if (error) throw error

      showToast('Thank you! Review submitted successfully.', 'success')
      setReviewBooking(null)
    } catch (err: any) {
      showToast('Failed to submit review: ' + err.message, 'error')
    } finally {
      setSubmittingReview(false)
    }
  }

  const downloadInvoice = (b: Booking) => {
    const priceVal = `₹${listPriceOf(b).toFixed(2)}`
    const discountVal = `₹${Number(b.discount_amount || 0).toFixed(2)}`
    const finalVal = `₹${finalPriceOf(b).toFixed(2)}`
    const invoiceContent = `
==============================================
               RWASH CAR DETAILING
                INVOICE RECEIPT
==============================================
Booking Reference ID : ${b.id}
Date & Time          : ${b.booking_date} at ${b.booking_time}
Service Name         : ${b.services?.name || 'Wash Package'}
Vehicle Details      : ${b.vehicle_type}
Booking Status       : ${b.status}
----------------------------------------------
Service Price        : ${priceVal}
Coupon Code          : ${b.coupon_code || 'None'}
Discount Amount      : ${discountVal}
Final Price          : ${finalVal}
Doorstep Location    : ${b.address || 'Standard Wash Center'}
==============================================
Thank you for choosing RWash Detailing Services!
==============================================
`
    const element = document.createElement('a')
    const file = new Blob([invoiceContent], { type: 'text/plain' })
    const objectUrl = URL.createObjectURL(file)
    element.href = objectUrl
    element.download = `Invoice_${b.id.substring(0, 8)}.txt`
    document.body.appendChild(element)
    element.click()
    document.body.removeChild(element)
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
    showToast('Invoice downloaded successfully', 'success')
  }

  const visibleBookings = useMemo(
    () => (filter === 'All' ? bookings : bookings.filter((b) => b.status === filter)),
    [bookings, filter]
  )

  return (
    <div className="space-y-6 text-left">
      <Reveal>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
            Booking History
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[var(--theme-text2,#334155)]">
            Track detailing schedules and write service reviews.
          </p>
        </div>
      </Reveal>

      {/* Filter — Animate UI Tabs */}
      <Reveal delay={0.04}>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as StatusFilter)}>
          <TabsList className="max-w-full flex-wrap">
            {FILTERS.map((f) => (
              <TabsTrigger key={f} value={f}>
                {f}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </Reveal>

      {loading ? (
        <Card className="elev-sm p-6">
          <SkeletonLoader rows={4} />
        </Card>
      ) : visibleBookings.length === 0 ? (
        <Card className="elev-sm py-16 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] text-[var(--theme-p,#1E293B)]">
            <CalendarDays className="h-6 w-6" />
          </span>
          <h3 className="text-sm font-bold text-[var(--theme-text,#0F172A)]">
            {filter === 'All' ? 'No Detailing History' : `No ${filter.toLowerCase()} bookings`}
          </h3>
          <p className="mx-auto mt-1 max-w-xs text-[11px] font-medium text-[var(--theme-text2,#334155)]">
            You haven't scheduled any wash appointments yet.
          </p>
        </Card>
      ) : (
        <Stagger className="space-y-4" gap={0.05}>
          {visibleBookings.map((b) => {
            const servPrice = `₹${finalPriceOf(b).toFixed(2)}`
            const canCancel =
              b.status === 'Pending' || b.status === 'Confirmed' || b.status === 'Assigned'

            return (
              <StaggerItem key={b.id}>
                <Card className="elev-sm p-5 transition-shadow duration-300 hover:elev-md">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-extrabold text-[var(--theme-text,#0F172A)]">
                          {b.services?.name || 'Walk-in'}
                        </h3>
                        <Badge tone={STATUS_TONE[b.status] || 'neutral'}>{b.status}</Badge>
                      </div>
                      <p className="mt-1 text-[11px] font-semibold text-[var(--theme-text2,#334155)]">
                        {b.vehicle_type} · {b.booking_date} at {b.booking_time}
                      </p>
                    </div>
                    <p className="text-base font-black text-[var(--theme-text,#0F172A)]">
                      {servPrice}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setSelectedBooking(b)}>
                      Details
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => downloadInvoice(b)}>
                      Invoice
                    </Button>
                    {b.status === 'Completed' && (
                      <Button variant="secondary" size="sm" onClick={() => openReviewModal(b)}>
                        Review
                      </Button>
                    )}
                    {canCancel && (
                      <Button variant="danger" size="sm" onClick={() => triggerCancel(b)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </Card>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}

      {/* Booking Details Modal */}
      <Modal
        isOpen={!!selectedBooking}
        onClose={() => setSelectedBooking(null)}
        title="Appointment Detailing Card"
      >
        {selectedBooking && (
          <div className="space-y-5 text-left">
            <div className="rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)] p-4">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--theme-text2,#334155)]">
                Detailing Package
              </span>
              <h3 className="mt-0.5 text-base font-extrabold text-[var(--theme-text,#0F172A)]">
                {selectedBooking.services?.name || 'Custom Package'}
              </h3>
              <div className="mt-3 flex items-center justify-between border-t border-[var(--theme-border,#E2E8F0)] pt-3">
                <span className="text-xs font-medium text-[var(--theme-text2,#334155)]">
                  Service Charge
                </span>
                <span className="text-base font-black text-[var(--theme-text,#0F172A)]">
                  ₹{finalPriceOf(selectedBooking).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="block text-[10px] font-bold uppercase text-[var(--theme-text2,#334155)]">
                  Vehicle
                </span>
                <span className="font-semibold text-[var(--theme-text,#0F172A)]">
                  {selectedBooking.vehicle_type}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-[var(--theme-text2,#334155)]">
                  Date & Slot
                </span>
                <span className="font-semibold text-[var(--theme-text,#0F172A)]">
                  {selectedBooking.booking_date} ({selectedBooking.booking_time})
                </span>
              </div>
            </div>

            {selectedBooking.address && (
              <div className="border-t border-[var(--theme-border,#E2E8F0)] pt-3">
                <span className="mb-1 block text-[10px] font-bold uppercase text-[var(--theme-text2,#334155)]">
                  Doorstep Service Location
                </span>
                <p className="text-xs font-medium text-[var(--theme-text,#0F172A)]">
                  {selectedBooking.address}
                </p>
              </div>
            )}

            {selectedBooking.notes && (
              <div className="border-t border-[var(--theme-border,#E2E8F0)] pt-3">
                <span className="mb-1 block text-[10px] font-bold uppercase text-[var(--theme-text2,#334155)]">
                  Special Notes
                </span>
                <p className="text-xs font-medium italic text-[var(--theme-text2,#334155)]">
                  {selectedBooking.notes}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Review Modal */}
      <Modal
        isOpen={!!reviewBooking}
        onClose={() => setReviewBooking(null)}
        title="Leave Detailing Feedback"
      >
        {reviewBooking && (
          <form onSubmit={submitReview} className="space-y-4 text-left">
            <div>
              <Label>Rating</Label>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="cursor-pointer rounded-md p-1 transition-transform duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
                    aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                    aria-pressed={star <= rating}
                  >
                    <Star
                      className={`h-6 w-6 ${
                        star <= rating
                          ? 'fill-amber-500 text-amber-500'
                          : 'text-[var(--theme-border,#E2E8F0)]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label htmlFor="review-comment">Your Feedback</Label>
              <Textarea
                id="review-comment"
                rows={4}
                required
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share your experience with our wash team..."
              />
            </div>

            <Button type="submit" size="lg" className="w-full" isLoading={submittingReview}>
              Post Review
            </Button>
          </form>
        )}
      </Modal>

      {/* Cancel Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
        title="Cancel Wash Appointment"
        message={`Are you sure you want to cancel your booking for ${cancelTarget?.booking_date}?`}
        confirmText="Yes, Cancel Appointment"
        isLoading={cancelling}
        isDanger
      />
    </div>
  )
}
