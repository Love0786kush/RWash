import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

import { isAllowedOrigin as allowed } from '../_shared/origins.ts'
const headers = (o: string | null) => {
  const h: Record<string, string> = { Vary: 'Origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }
  if (o && allowed(o)) h['Access-Control-Allow-Origin'] = o
  h['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type, x-webhook-signature, x-webhook-timestamp, x-webhook-event-id'
  h['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  return h
}
const json = (b: object, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json', ...h } })
const env = (n: string) => { const v = Deno.env.get(n)?.trim(); if (!v) throw new Error('missing_secret'); return v }

async function signature(raw: string, timestamp: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('CASHFREE_SECRET_KEY')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + raw))
  return btoa(String.fromCharCode(...new Uint8Array(signed)))
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  const len = Math.max(x.length, y.length)
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

async function fingerprint(raw: string, timestamp: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(timestamp + raw))
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
}

function timestampMs(value: string): number {
  if (/^\d+$/.test(value)) {
    const n = Number(value)
    return n > 1e12 ? n : n * 1000
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : NaN
}

const FAILED_TYPES = new Set(['PAYMENT_FAILED', 'PAYMENT_USER_DROPPED'])
const FAILED_STATUSES = new Set(['FAILED', 'EXPIRED', 'TERMINATED', 'CANCELLED', 'USER_DROPPED'])

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin'); const h = headers(origin)
  if (req.method === 'OPTIONS') return new Response(null, { headers: h })
  if (!allowed(origin)) return json({ error: 'forbidden_origin' }, 403, h)
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, h)

  try {
    const raw = await req.text()
    const timestamp = String(req.headers.get('x-webhook-timestamp') || '').trim()
    const received = String(req.headers.get('x-webhook-signature') || '').trim()
    if (!timestamp || !received) return json({ error: 'missing_signature' }, 401, h)

    const ts = timestampMs(timestamp)
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
      return json({ error: 'stale_webhook' }, 401, h)
    }

    const expected = await signature(raw, timestamp)
    if (!constantTimeEqual(expected, received)) return json({ error: 'invalid_signature' }, 401, h)

    const event = JSON.parse(raw) as {
      type?: string
      data?: {
        order?: { order_id?: string; order_amount?: number | string; order_currency?: string }
        payment?: { payment_status?: string; payment_amount?: number | string }
      }
    }
    const orderId = String(event?.data?.order?.order_id || '').trim()
    if (!/^rwash_[A-Za-z0-9_-]+$/.test(orderId)) return json({ received: true }, 200, h)

    const paymentStatus = String(event?.data?.payment?.payment_status || '').toUpperCase()
    const paid = event?.type === 'PAYMENT_SUCCESS' || paymentStatus === 'SUCCESS'
    const failed = !paid && (FAILED_TYPES.has(String(event?.type || '')) || FAILED_STATUSES.has(paymentStatus))
    if (!paid && !failed) return json({ received: true }, 200, h)

    const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } })

    const { data: booking } = await supabase.from('bookings')
      .select('id, payment_status, payment_amount')
      .eq('cashfree_order_id', orderId).maybeSingle()
    if (!booking) return json({ received: true, unknown_order: true }, 200, h)

    if (paid) {
      const chargedRaw = event?.data?.order?.order_amount ?? event?.data?.payment?.payment_amount
      const charged = Number(chargedRaw)
      const expectedAmount = Number(booking.payment_amount)
      // M4: fail closed — a signed event without a usable amount must never
      // skip the DB amount comparison or mark a booking paid.
      if (chargedRaw === undefined || chargedRaw === null || chargedRaw === '' || !Number.isFinite(charged)) {
        console.log('cashfree-webhook amount_missing order=' + orderId)
        return json({ error: 'amount_missing' }, 400, h)
      }
      const amountOk = Number.isFinite(expectedAmount) && expectedAmount > 0 &&
        Math.abs(charged - expectedAmount) <= 0.01
      if (!amountOk) {
        console.log('cashfree-webhook amount_mismatch order=' + orderId)
        return json({ received: true, amount_mismatch: true }, 200, h)
      }

      if (String(booking.payment_status || '').toLowerCase() !== 'paid') {
        const { error } = await supabase.from('bookings').update({
          payment_status: 'paid', payment_reference: orderId, sync_updated_at: new Date().toISOString(),
        }).eq('id', booking.id)
        if (error) return json({ error: 'booking_update_failed' }, 500, h)
      }
    } else if (String(booking.payment_status || '').toLowerCase() !== 'paid' && String(booking.payment_status || '').toLowerCase() !== 'failed') {
      const { error } = await supabase.from('bookings').update({ payment_status: 'failed' }).eq('id', booking.id)
      if (error) return json({ error: 'booking_update_failed' }, 500, h)
    }

    const eventId = String(req.headers.get('x-webhook-event-id') || '').trim() || await fingerprint(raw, timestamp)
    const { error: dupeError } = await supabase.from('webhook_events')
      .insert({ provider: 'cashfree', event_id: eventId.slice(0, 200) })
    if (dupeError && String(dupeError.code || '') !== '23505') {
      console.log('cashfree-webhook event_insert_error=' + String(dupeError.code || 'unknown'))
    }

    await supabase.from('admin_audit_log').insert({
      actor: null, action: paid ? 'payment_success' : 'payment_failed', target_type: 'booking',
      target_id: booking.id, metadata: { provider: 'cashfree', order_id: orderId, event: event?.type || null }, source: 'webhook',
    }).then(() => {}).catch(() => {})

    return json({ received: true }, 200, h)
  } catch {
    return json({ error: 'webhook_error' }, 500, h)
  }
})
