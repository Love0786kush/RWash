import React, { useState, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import {
  RiCalendarLine,
  RiSearchLine,
  RiCheckboxCircleFill,
  RiMapPinLine,
  RiUserLine,
  RiFileTextLine,
} from '@remixicon/react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Chip, type ChipColor } from '@/components/base/badges/chip'
import { SearchField } from '@/components/base/search-field/search-field'
import { Pagination } from '@/components/base/pagination/pagination'
import { Skeleton } from '@/components/base/skeleton/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '@/components/base/table/table'
import { cx } from '@/utils/cx'
import { WasherPanel } from '../components/WasherPanel'
import { playNewBookingAlertSound, requestNotificationPermission, triggerDesktopNotification } from '../utils/audioAlert'
import { downloadInvoicePDF, InvoiceData } from '../utils/invoiceGenerator'
import { sendBookingConfirmationEmail, sendBookingStatusUpdateEmail } from '../utils/emailService'
import { notificationService } from '../services/notificationService'

interface Customer {
  name: string;
  email: string | null;
  phone: string | null;
}

interface Service {
  name: string;
  price: number;
  category: string | null;
}

interface Booking {
  id: string;
  vehicle_type: string;
  vehicle_number?: string | null;
  vehicle_make?: string | null;
  vehicle_model?: string | null;
  vehicle_color?: string | null;
  booking_date: string;
  booking_time: string;
  status: 'Pending' | 'Confirmed' | 'Assigned' | 'Completed' | 'Cancelled';
  booking_source?: 'app' | 'website';
  notes: string | null;
  created_at: string;
  customers: Customer | null;
  services: Service | null;
  coupon_code?: string | null;
  discount_amount?: number | null;
  price_breakdown?: {
    list_price?: number;
    service_discount_amount?: number;
    coupon_discount_amount?: number;
    total_discount?: number;
    total?: number;
  } | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

const STATUS_CHIP_COLORS: Record<Booking['status'], ChipColor> = {
  Pending: 'yellow',
  Confirmed: 'purple',
  Assigned: 'blue',
  Completed: 'lime',
  Cancelled: 'rose',
}

const listPriceOf = (booking: Booking) =>
  Number(booking.price_breakdown?.list_price ?? booking.services?.price ?? 0)
const finalPriceOf = (booking: Booking) =>
  Number(booking.price_breakdown?.total ?? Math.max(0, listPriceOf(booking) - Number(booking.discount_amount || 0)))
const couponDiscountOf = (booking: Booking) =>
  Number(booking.price_breakdown?.coupon_discount_amount ?? (booking.coupon_code ? booking.discount_amount || 0 : 0))

export const Bookings: React.FC = () => {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState('All')
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const ITEMS_PER_PAGE = 8
  
  // Modal for detail inspection
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [editDate, setEditDate] = useState('')
  const [editTime, setEditTime] = useState('')
  const [savingSchedule, setSavingSchedule] = useState(false)

  // Popup khulte hi manual date/time fields booking ki current values se bharo.
  useEffect(() => {
    if (selectedBooking) {
      setEditDate(selectedBooking.booking_date || '')
      setEditTime(selectedBooking.booking_time || '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBooking?.id])

  const { showToast } = useToast()
  const statusOptions = ['All', 'Pending', 'Confirmed', 'Assigned', 'Completed', 'Cancelled']

  // Manual date/time change (popup se) — booking reschedule.
  const saveSchedule = async () => {
    if (!selectedBooking || !editDate || !editTime.trim()) return
    setSavingSchedule(true)
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ booking_date: editDate, booking_time: editTime.trim() })
        .eq('id', selectedBooking.id)
      if (error) throw error
      setSelectedBooking({ ...selectedBooking, booking_date: editDate, booking_time: editTime.trim() })
      showToast('Booking date/time updated', 'success')
      fetchBookings(true)
    } catch (err: any) {
      showToast('Failed to update date/time: ' + err.message, 'error')
    } finally {
      setSavingSchedule(false)
    }
  }

  const fetchBookings = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const from = (currentPage - 1) * ITEMS_PER_PAGE
      const to = from + ITEMS_PER_PAGE - 1

      let query = supabase
        .from('bookings')
        .select(`
          *,
          customers!bookings_customer_id_fk (
            name,
            email,
            phone
          ),
          services!bookings_service_id_fk (
            name,
            price,
            category
          )
        `, { count: 'exact' })
        
      if (selectedStatus !== 'All') {
        query = query.eq('status', selectedStatus as Booking['status'])
      }

      const ordered = query.order('created_at', { ascending: false })
      const term = searchTerm.trim().toLowerCase()

      if (term) {
        const { data, error } = await ordered
        if (error) throw error
        const matches = ((data as unknown as Booking[]) || []).filter((b) => {
          const customerName = b.customers?.name || ''
          const vehicleType = b.vehicle_type || ''
          const serviceName = b.services?.name || ''
          return (
            customerName.toLowerCase().includes(term) ||
            vehicleType.toLowerCase().includes(term) ||
            serviceName.toLowerCase().includes(term)
          )
        })
        setBookings(matches.slice(from, to + 1))
        setTotalCount(matches.length)
      } else {
        const { data, count, error } = await ordered.range(from, to)
        if (error) throw error
        setBookings((data as unknown as Booking[]) || [])
        setTotalCount(count || 0)
      }
    } catch (err: any) {
      showToast('Error fetching bookings: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchBookings()
  }, [currentPage, selectedStatus, searchTerm])

  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm, selectedStatus])

  // Setup Realtime Sync & Audio Alerts (no polling — realtime handles updates)
  useEffect(() => {
    requestNotificationPermission()

    const channel = supabase
      .channel('bookings-live-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        fetchBookings(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentPage, selectedStatus, searchTerm])

  // Route highlight handler
  const location = useLocation()
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    const highlightId = query.get('highlightId')
    if (highlightId) {
      const fetchSpecificBooking = async () => {
        try {
          const { data, error } = await supabase
            .from('bookings')
            .select(`
              *,
              customers!bookings_customer_id_fk (
                name,
                email,
                phone
              ),
              services!bookings_service_id_fk (
                name,
                price,
                category
              )
            `)
            .eq('id', highlightId)
            .single()

          if (data && !error) {
            setSelectedBooking(data as unknown as Booking)
          }
        } catch (err) {
          console.error('Error fetching highlighted booking:', err)
        }
      }
      fetchSpecificBooking()
    }
  }, [location.search])

  const updateBookingStatus = async (id: string, newStatus: Booking['status']) => {
    setUpdatingId(id)
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ status: newStatus })
        .eq('id', id)

      if (error) throw error
      
      // Dispatch status update notification to database & automatic email to client
      try {
        const { data: bookingDetail } = await supabase
          .from('bookings')
          .select('id, booking_date, booking_time, vehicle_type, customer_id, customers!bookings_customer_id_fk(name, email), services!bookings_service_id_fk(name)')
          .eq('id', id)
          .single()

        // Push FCM to the customer for every status change.
        try {
          const customerId = bookingDetail?.customer_id
          const { data: customerRow } = customerId
            ? await supabase.from('customers').select('user_id').eq('id', customerId).maybeSingle()
            : { data: null }
          if (customerRow?.user_id) {
            await notificationService.sendNotification({
              type: 'user',
              userId: customerRow.user_id,
              title: `Booking ${newStatus}`,
              body: `Your ${(bookingDetail?.services as any)?.name || 'wash'} booking for ${bookingDetail?.booking_date} at ${bookingDetail?.booking_time} is now ${newStatus}.`,
              deepLink: '/bookings',
            })
          }
        } catch (pushErr) {
          console.warn('Booking status push failed:', pushErr)
        }

        if (bookingDetail && bookingDetail.customer_id) {
          await supabase.from('notifications').insert({
            title: `Wash Status Update`,
            message: `Your booking for "${(bookingDetail.services as any)?.name || 'Wash'}" (${bookingDetail.vehicle_type}) has been marked as ${newStatus}.`,
            customer_id: bookingDetail.customer_id,
            is_read: false
          })
        }

        if (bookingDetail && (bookingDetail.customers as any)?.email) {
          sendBookingStatusUpdateEmail({
            customerEmail: (bookingDetail.customers as any).email,
            customerName: (bookingDetail.customers as any).name || 'Valued Customer',
            bookingId: bookingDetail.id,
            newStatus: newStatus as any,
            serviceName: (bookingDetail.services as any)?.name || 'Detailing Wash',
            bookingDate: bookingDetail.booking_date,
            bookingTime: bookingDetail.booking_time,
            vehicleInfo: bookingDetail.vehicle_type
          })
        }
      } catch (notiErr) {
        console.warn('Failed to post status notification/email:', notiErr)
      }
      
      showToast(`Booking marked as ${newStatus} & update email dispatched`, 'success')
      
      setBookings((prev) =>
          prev.map((b) => (b.id === id ? { ...b, status: newStatus } : b))
      )

      if (selectedBooking && selectedBooking.id === id) {
        setSelectedBooking((prev) => prev ? { ...prev, status: newStatus } : null)
      }
    } catch (err: any) {
      showToast('Failed to update status: ' + err.message, 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const filteredBookings = bookings.filter((b) => {
    const customerName = b.customers?.name || ''
    const vehicleType = b.vehicle_type || ''
    const serviceName = b.services?.name || ''
    
    return (
      customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      vehicleType.toLowerCase().includes(searchTerm.toLowerCase()) ||
      serviceName.toLowerCase().includes(searchTerm.toLowerCase())
    )
  })

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE)

  const getStatusBadge = (status: Booking['status']) => (
    <Chip variant="caption" color={STATUS_CHIP_COLORS[status] || 'yellow'}>
      {status}
    </Chip>
  )

  const selectStatus = (status: string) => {
    setSelectedStatus(status)
    setCurrentPage(1)
  }

  return (
    <div className="flex w-full flex-col gap-6">
      {/* Page Header */}
      <div className="flex flex-col gap-0.5">
        <h1 className="text-title-1-semibold text-text-primary">Wash Bookings</h1>
        <p className="text-body-regular text-text-secondary">Track, schedule, and update status of client wash orders.</p>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <SearchField
          aria-label="Search bookings"
          placeholder="Search by customer name, vehicle, or service..."
          value={searchTerm}
          onChange={setSearchTerm}
          shape="rounded"
          className="w-full flex-1"
        />

        {/* Status filters */}
        <div className="flex flex-col gap-2 lg:w-auto">
          <span className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Status</span>
          <div className="flex gap-1.5 overflow-x-auto">
            {statusOptions.map((status) => (
              <Chip
                key={status}
                variant="caption"
                color={selectedStatus === status ? 'orange' : 'soft'}
                role="button"
                tabIndex={0}
                aria-pressed={selectedStatus === status}
                onClick={() => selectStatus(status)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    selectStatus(status)
                  }
                }}
                className={cx(
                  'cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                  selectedStatus === status && 'shadow-xs',
                )}
              >
                {status}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      {/* Main Table Content */}
      {loading ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
          <div className="flex flex-col gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 border-b border-separator-border py-3">
                <Skeleton shape="text" className="h-4 w-1/5" />
                <Skeleton shape="text" className="h-4 w-1/6" />
                <Skeleton shape="text" className="h-4 w-1/6" />
                <Skeleton shape="text" className="h-4 w-1/4" />
                <Skeleton shape="text" className="h-4 w-1/6" />
              </div>
            ))}
          </div>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default py-16 text-center shadow-xs">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary">
            <RiCalendarLine className="size-7" aria-hidden />
          </div>
          <h3 className="text-title-3-semibold text-text-primary">No Bookings Found</h3>
          <p className="mx-auto mt-1 max-w-xs text-body-regular text-text-secondary">
            There are no booking entries matching the current filter.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-3xl border border-border-table bg-background-primary-default shadow-xs">
            <Table aria-label="Wash bookings" size="sm" selectionMode="none" className="min-w-[960px]">
              <TableHeader>
                <TableColumn id="customer" isRowHeader>Customer Name</TableColumn>
                <TableColumn id="source">Source</TableColumn>
                <TableColumn id="vehicle">Vehicle Type</TableColumn>
                <TableColumn id="service">Requested Service</TableColumn>
                <TableColumn id="date">Date &amp; Time</TableColumn>
                <TableColumn id="payment">Payment &amp; Deposit</TableColumn>
                <TableColumn id="status">Status</TableColumn>
                <TableColumn id="actions" className="text-end">Actions</TableColumn>
              </TableHeader>
              <TableBody>
                {filteredBookings.map((booking) => {
                  const custName = booking.customers?.name || 'Walk-in Customer'
                  const servName = booking.services?.name || 'Custom Wash'
                  const servPrice = booking.services?.price ? `₹${parseFloat(booking.services.price.toString()).toFixed(2)}` : '-'

                  return (
                    <TableRow key={booking.id} id={booking.id} className="hover:bg-background-secondary-hover">
                      <TableCell className="text-body-medium text-text-primary">{custName}</TableCell>
                      <TableCell>
                        <Chip variant="caption" color={booking.booking_source === 'app' ? 'lime' : 'neutral'}>
                          {booking.booking_source === 'app' ? 'App' : 'Website'}
                        </Chip>
                      </TableCell>
                      <TableCell className="text-body-medium text-text-secondary">
                        {booking.vehicle_type}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-body-medium text-text-primary">{servName}</span>
                          <span className="text-body-2-medium tabular-nums text-text-secondary">{servPrice}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="whitespace-nowrap text-body-medium text-text-primary">{booking.booking_date}</span>
                          <span className="inline-flex items-center gap-1 text-body-2-medium text-text-secondary">
                            <RiCalendarLine className="size-3 text-foreground-icon-secondary" aria-hidden />
                            {booking.booking_time}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const notesStr = booking.notes || ''
                          const isPayOnService = notesStr.includes('Pay on Service')
                          const paidMatch = notesStr.match(/Paid Today:\s*₹(\d+)/)
                          const dueMatch = notesStr.match(/Due at Doorstep:\s*₹(\d+)/)
                          const utrMatch = notesStr.match(/UTR:\s*([A-Za-z0-9]+)/)

                          const paidLabel = paidMatch ? `₹${paidMatch[1]}` : isPayOnService ? '₹99' : 'Paid in full'
                          const dueAmt = dueMatch ? dueMatch[1] : '0'
                          const utrVal = utrMatch ? utrMatch[1] : null

                          return (
                            <div className="flex flex-col gap-1">
                              <div className="whitespace-nowrap text-body-2-medium text-text-primary">
                                {paidLabel === 'Paid in full' ? (
                                  <span className="text-text-primary">Paid in full</span>
                                ) : (
                                  <>Paid: <span className="tabular-nums text-text-primary">{paidLabel}</span></>
                                )}
                                <span className="mx-1.5 text-text-tertiary">•</span>
                                Due: <span className="tabular-nums text-text-secondary">₹{dueAmt}</span>
                              </div>
                              {utrVal && (
                                <span className="block font-mono text-caption-1-medium text-text-secondary">
                                  UTR: {utrVal}
                                </span>
                              )}
                            </div>
                          )
                        })()}
                      </TableCell>
                      <TableCell>{getStatusBadge(booking.status)}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1.5">
                          <IconButton
                            icon={RiSearchLine}
                            size="small"
                            aria-label="Inspect details"
                            title="Inspect Details"
                            onClick={() => setSelectedBooking(booking)}
                          />
                          <IconButton
                            icon={RiFileTextLine}
                            size="small"
                            aria-label="Download and send PDF tax invoice"
                            title="Download & Send PDF Tax Invoice"
                            onClick={() => {
                              const invData: InvoiceData = {
                                invoiceNumber: `INV-${booking.id.slice(0, 6).toUpperCase()}`,
                                bookingId: booking.id,
                                customerName: booking.customers?.name || 'Customer User',
                                customerEmail: booking.customers?.email || 'customer@example.com',
                                customerPhone: booking.customers?.phone || undefined,
                                customerAddress: booking.address || undefined,
                                vehicleInfo: booking.vehicle_type || undefined,
                                serviceName: booking.services?.name || 'Detailing Wash Pack',
                                servicePrice: booking.services?.price || 499,
                                discountAmount: booking.discount_amount || 0,
                                couponCode: booking.coupon_code || undefined,
                                bookingDate: booking.booking_date,
                                bookingTime: booking.booking_time,
                                status: booking.status || 'Confirmed',
                                createdAt: booking.created_at || new Date().toISOString()
                              }
                              downloadInvoicePDF(invData)
                              sendBookingConfirmationEmail(invData)
                              showToast(`📄 PDF Invoice generated & emailed to ${invData.customerEmail}`, 'success')
                            }}
                          />
                          {booking.status === 'Pending' && (
                            <IconButton
                              icon={RiCheckboxCircleFill}
                              size="small"
                              aria-label="Confirm appointment"
                              title="Confirm Appointment"
                              disabled={updatingId === booking.id}
                              onClick={() => updateBookingStatus(booking.id, 'Confirmed')}
                            />
                          )}
                          {booking.status === 'Confirmed' && (
                            <IconButton
                              icon={RiUserLine}
                              size="small"
                              aria-label="Select washer"
                              title="Select washer"
                              onClick={() => setSelectedBooking(booking)}
                            />
                          )}
                          {booking.status === 'Assigned' && (
                            <IconButton
                              icon={RiCheckboxCircleFill}
                              size="small"
                              aria-label="Complete wash"
                              title="Complete Wash"
                              disabled={updatingId === booking.id}
                              onClick={() => updateBookingStatus(booking.id, 'Completed')}
                            />
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex flex-col items-center justify-between gap-4 px-2 pt-2 sm:flex-row">
              <span className="text-body-2-medium text-text-secondary">
                Showing {bookings.length} of {totalCount} bookings
              </span>
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                onChange={setCurrentPage}
                aria-label="Bookings pages"
              />
            </div>
          )}
        </div>
      )}

      {/* Booking Inspector Modal */}
      <Modal
        isOpen={!!selectedBooking}
        onClose={() => setSelectedBooking(null)}
        title="Booking Details"
        size="lg"
      >
        {selectedBooking && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-4 rounded-3xl border border-border-button-default bg-background-secondary-default p-4">
              <div className="min-w-0">
                <p className="text-caption-1-semibold uppercase text-text-tertiary">Booking ID</p>
                <p className="max-w-[200px] truncate text-body-medium text-text-primary" title={selectedBooking.id}>
                  {selectedBooking.id}
                </p>
              </div>
              <div>{getStatusBadge(selectedBooking.status)}</div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-3">
                <h4 className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">
                  Customer Info
                </h4>
                <div className="flex flex-col gap-2 rounded-2xl border border-border-button-default bg-background-primary-default p-3 text-body-regular">
                  <p className="text-body-medium text-text-primary">{selectedBooking.customers?.name || 'Walk-in'}</p>
                  <p className="text-text-secondary">
                    <span className="me-1 text-text-tertiary">Email:</span>
                    {selectedBooking.customers?.email || 'N/A'}
                  </p>
                  <p className="text-text-secondary">
                    <span className="me-1 text-text-tertiary">Phone:</span>
                    {selectedBooking.customers?.phone ? (
                      <a href={`tel:${selectedBooking.customers.phone}`} className="text-text-primary underline hover:text-text-secondary">
                        {selectedBooking.customers.phone}
                      </a>
                    ) : 'N/A'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <h4 className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">
                  Vehicle &amp; Service
                </h4>
                <div className="flex flex-col gap-2 rounded-2xl border border-border-button-default bg-background-primary-default p-3 text-body-regular">
                  <p className="text-body-medium text-text-primary">{selectedBooking.services?.name || 'Custom Wash'}</p>
                  <p className="text-text-secondary">
                    <span className="me-1 text-text-tertiary">Vehicle Type:</span>
                    {selectedBooking.vehicle_type}
                  </p>
                  {(selectedBooking.vehicle_number || selectedBooking.vehicle_make || selectedBooking.vehicle_model) && (
                    <p className="text-text-secondary">
                      <span className="me-1 text-text-tertiary">Vehicle:</span>
                      {[selectedBooking.vehicle_make, selectedBooking.vehicle_model, selectedBooking.vehicle_number].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <p className="text-text-secondary">
                    <span className="me-1 text-text-tertiary">Original Price:</span>
                    ₹{listPriceOf(selectedBooking).toFixed(2)}
                  </p>
                  {Number(selectedBooking.price_breakdown?.service_discount_amount || 0) > 0 && (
                    <p className="text-status-lime-text">
                      <span className="me-1 text-text-tertiary">Service Offer:</span>
                      -₹{Number(selectedBooking.price_breakdown?.service_discount_amount).toFixed(2)}
                    </p>
                  )}
                  {selectedBooking.coupon_code && (
                    <p className="text-status-rose-text">
                      <span className="me-1 text-text-tertiary">Coupon:</span>
                      {selectedBooking.coupon_code} (-₹{couponDiscountOf(selectedBooking).toFixed(2)})
                    </p>
                  )}
                  <p className={Number(selectedBooking.discount_amount || 0) > 0 ? 'text-status-lime-text' : 'text-body-medium text-text-primary'}>
                    <span className="me-1 text-text-tertiary">Final Price:</span>
                    ₹{finalPriceOf(selectedBooking).toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Payment & Deposit Summary Box */}
              <div className="col-span-2 flex flex-col gap-2">
                <h4 className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">
                  Payment &amp; Deposit Details
                </h4>
                {(() => {
                  const notesStr = selectedBooking.notes || ''
                  const isPayOnService = notesStr.includes('Pay on Service')
                  const paidMatch = notesStr.match(/Paid Today:\s*₹(\d+)/)
                  const dueMatch = notesStr.match(/Due at Doorstep:\s*₹(\d+)/)
                  const utrMatch = notesStr.match(/UTR:\s*([A-Za-z0-9]+)/)

                  const paidLabel = paidMatch ? `₹${paidMatch[1]}` : isPayOnService ? '₹99' : 'Paid in full'
                  const dueAmt = dueMatch ? dueMatch[1] : '0'
                  const utrVal = utrMatch ? utrMatch[1] : null

                  return (
                    <div className="flex flex-col gap-2 rounded-3xl border border-border-button-default bg-background-secondary-default p-4 text-body-2-medium">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-body-medium text-text-secondary">Selected Payment Method:</span>
                        <span className="rounded-2lg border border-border-button-default bg-background-primary-default px-2.5 py-1 text-body-medium text-text-primary">
                          {isPayOnService ? 'Pay on Service (₹99 token advance)' : 'Full online payment'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t border-border-button-default pt-2 text-text-secondary">
                        <div>Paid Online Today: <strong className="text-body-medium tabular-nums text-status-orange-text">{paidLabel}</strong></div>
                        <div>Balance Due at Doorstep: <strong className="text-body-medium tabular-nums text-status-blue-text">₹{dueAmt}</strong></div>
                      </div>
                      {utrVal && (
                        <div className="border-t border-border-button-default pt-2 text-text-tertiary">
                          Client UTR / Transaction Ref No: <strong className="font-mono text-text-primary">{utrVal}</strong>
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>

              <div className="col-span-2 flex flex-col gap-3">
                <h4 className="flex items-center gap-1.5 text-caption-1-semibold uppercase tracking-wider text-text-tertiary">
                  <RiCalendarLine className="size-3.5 text-foreground-icon-secondary" aria-hidden /> Scheduling &amp; Notes
                </h4>
                <div className="flex flex-col gap-3 rounded-2xl border border-border-button-default bg-background-primary-default p-3 text-body-regular">
                  {['Pending', 'Confirmed', 'Accepted', 'Assigned'].includes(selectedBooking.status) ? (
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="flex flex-col gap-1.5 text-body-medium">Booking date
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                        />
                      </label>
                      <label className="flex flex-col gap-1.5 text-body-medium">Booking time
                        <input
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                          placeholder="05:00 PM"
                          aria-label="Booking time"
                          className="h-11 w-36 rounded-xl border border-border-button-default bg-background-primary-default px-3.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                        />
                      </label>
                      <Button
                        size="small"
                        disabled={savingSchedule || !editDate || !editTime.trim() || (editDate === selectedBooking.booking_date && editTime.trim() === selectedBooking.booking_time)}
                        onClick={saveSchedule}
                      >
                        Save date/time
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-6">
                      <p className="text-text-secondary">
                        <span className="me-1 text-text-tertiary">Date:</span>
                        {selectedBooking.booking_date}
                      </p>
                      <p className="text-text-secondary">
                        <span className="me-1 text-text-tertiary">Time:</span>
                        {selectedBooking.booking_time}
                      </p>
                    </div>
                  )}
                  {(selectedBooking.address || (selectedBooking.latitude && selectedBooking.longitude)) && (
                    <div className="border-t border-border-button-default pt-2.5">
                      <p className="text-caption-1-semibold text-text-tertiary">Doorstep address:</p>
                      {(() => {
                        // Address par click -> usi location ka Google Maps route khulta hai.
                        // Coords hon to exact pin, warna address text se search/directions.
                        const dest = selectedBooking.latitude && selectedBooking.longitude
                          ? `${selectedBooking.latitude},${selectedBooking.longitude}`
                          : selectedBooking.address
                        const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest || '')}`
                        return (
                          <>
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open location in Google Maps"
                              className="mt-1 block text-body-2-medium leading-normal text-text-secondary underline decoration-transparent underline-offset-2 transition-colors hover:text-text-primary hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring rounded-sm"
                            >
                              {selectedBooking.address || `${selectedBooking.latitude}, ${selectedBooking.longitude}`}
                            </a>
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-body-2-medium text-text-primary underline hover:text-text-secondary"
                            >
                              <RiMapPinLine className="size-4" aria-hidden /> Open in Google Maps
                            </a>
                          </>
                        )
                      })()}
                    </div>
                  )}
                  {selectedBooking.notes && (
                    <div className="border-t border-border-button-default pt-2.5">
                      <p className="text-caption-1-semibold text-text-tertiary">Customer Notes:</p>
                      <p className="mt-1 text-body-2-medium italic leading-relaxed text-text-secondary">
                        "{selectedBooking.notes}"
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <WasherPanel bookingId={selectedBooking.id} status={selectedBooking.status} />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator-border pt-4">
              <span className="text-body-2-medium text-text-tertiary">
                Received on {new Date(selectedBooking.created_at).toLocaleDateString()}
              </span>

              <div className="flex gap-2">
                 {selectedBooking.status === 'Pending' && (
                  <>
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={updatingId === selectedBooking.id}
                      onClick={() => updateBookingStatus(selectedBooking.id, 'Cancelled')}
                    >
                      Cancel Booking
                    </Button>
                    <Button
                      variant="primary"
                      size="small"
                      disabled={updatingId === selectedBooking.id}
                      onClick={() => updateBookingStatus(selectedBooking.id, 'Confirmed')}
                    >
                      Confirm Appointment
                    </Button>
                  </>
                )}
                {selectedBooking.status === 'Confirmed' && (
                  <>
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={updatingId === selectedBooking.id}
                      onClick={() => updateBookingStatus(selectedBooking.id, 'Cancelled')}
                    >
                      Cancel Booking
                    </Button>
                  </>
                )}
                {selectedBooking.status === 'Assigned' && (
                  <>
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={updatingId === selectedBooking.id}
                      onClick={() => updateBookingStatus(selectedBooking.id, 'Cancelled')}
                    >
                      Cancel Booking
                    </Button>
                    <Button
                      variant="primary"
                      size="small"
                      disabled={updatingId === selectedBooking.id}
                      onClick={() => updateBookingStatus(selectedBooking.id, 'Completed')}
                    >
                      Complete Wash
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
