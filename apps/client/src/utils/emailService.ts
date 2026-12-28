// Email Service Utility for Automatic Booking Confirmation & Status Update Emails via EmailJS

import { InvoiceData } from './invoiceGenerator'

// Credentials come from the build environment only — never ship hardcoded
// fallbacks, otherwise the public key/template IDs are extractable from the
// bundle and can be abused for quota theft / spam.
const EMAILJS_SERVICE_ID = import.meta.env.VITE_EMAILJS_SERVICE_ID as string | undefined
const EMAILJS_TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string | undefined
const EMAILJS_PUBLIC_KEY = import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string | undefined

const isEmailConfigured = () =>
  Boolean(EMAILJS_SERVICE_ID && EMAILJS_TEMPLATE_ID && EMAILJS_PUBLIC_KEY)

// Automatic Booking Confirmation Email Sender via EmailJS API
export const sendBookingConfirmationEmail = async (data: InvoiceData): Promise<{ success: boolean; message: string }> => {
  if (!isEmailConfigured()) {
    if (import.meta.env.DEV) console.warn('[email] EmailJS is not configured (VITE_EMAILJS_* missing)')
    return {
      success: false,
      message: 'Email service is not configured.',
    }
  }

  try {
    if (import.meta.env.DEV) console.log('[email] sending confirmation')

    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        service_id: EMAILJS_SERVICE_ID,
        template_id: EMAILJS_TEMPLATE_ID,
        user_id: EMAILJS_PUBLIC_KEY,
        template_params: {
          to_email: data.customerEmail,
          email: data.customerEmail,
          user_email: data.customerEmail,
          recipient_email: data.customerEmail,
          customer_email: data.customerEmail,
          to_name: data.customerName,
          name: data.customerName,
          booking_id: data.bookingId,
          invoice_number: data.invoiceNumber,
          service_name: data.serviceName,
          service_price: data.servicePrice,
          paid_amount: data.paidAmount || 99,
          due_amount: data.dueAtDoorstep || 0,
          booking_date: data.bookingDate,
          booking_time: data.bookingTime,
          customer_address: data.customerAddress || 'Doorstep Location',
          vehicle_info: data.vehicleInfo || 'Car',
          payment_mode: data.paymentMode || 'Pay on Service (₹99 Token Advance)',
          utr_number: data.utrNumber || 'N/A'
        }
      })
    })

    const resText = await res.text()

    if (res.ok) {
      return {
        success: true,
        message: `⚡ Email automatically delivered to ${data.customerEmail}`
      }
    } else {
      if (import.meta.env.DEV) console.warn('[email] provider notice', res.status)
      return {
        success: false,
        message: `EmailJS API Notice: ${resText}`
      }
    }
  } catch (err: any) {
    if (import.meta.env.DEV) console.error('[email] dispatch error', err)
    return {
      success: false,
      message: err.message || 'Failed to dispatch email'
    }
  }
}

// Optional Manual Gmail Composer Helper
export const openGmailComposer = (data: InvoiceData) => {
  const subject = encodeURIComponent(`🚗 Booking Confirmed - RWash Invoice #${data.invoiceNumber}`)
  const bodyText = encodeURIComponent(
`Hi ${data.customerName},

Thank you for choosing RWash Auto Detailing! Your appointment slot is confirmed.

=== BOOKING DETAILS ===
Booking ID: #${data.bookingId}
Invoice Number: ${data.invoiceNumber}
Service Package: ${data.serviceName} (₹${data.servicePrice})
Vehicle Info: ${data.vehicleInfo || 'N/A'}
Date & Slot: ${data.bookingDate} at ${data.bookingTime}
Doorstep Location: ${data.customerAddress}

=== PAYMENT SUMMARY ===
Payment Mode: ${data.paymentMode || 'Pay on Service'}
Paid Today (UPI Token): ₹${data.paidAmount || 99}
Balance Due at Doorstep: ₹${data.dueAtDoorstep || 0}
${data.utrNumber ? 'UPI UTR Ref No: ' + data.utrNumber : ''}

Thank you for choosing RWash Auto Detailing!`
  )

  const gmailWebComposerUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(data.customerEmail)}&su=${subject}&body=${bodyText}`
  window.open(gmailWebComposerUrl, '_blank')
}
