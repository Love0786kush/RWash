import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DEFAULT_ORIGINS = ['https://rwash.com', 'https://www.rwash.com', 'https://rwash.in', 'https://www.rwash.in']
const allowed = (o: string | null) => {
  if (!o) return true // Cashfree server-to-server calls do not send Origin
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...extra].includes(o)
}
const headers = (o: string | null) => {
  const h: Record<string, string> = { Vary: 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  if (o && allowed(o)) h['Access-Control-Allow-Origin'] = o
  h['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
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

async function fingerprint(raw: string, timestamp: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(timestamp + raw))
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
}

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
    const expected = await signature(raw, timestamp)
    if (expected !== received) return json({ error: 'invalid_signature' }, 401, h)

    const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } })
    const eventId = req.headers.get('x-webhook-event-id')?.trim() || await fingerprint(raw, timestamp)
    const { error: dupeError } = await supabase.from('webhook_events').insert({ provider: 'cashfree', event_id: eventId.slice(0, 200) })
    if (dupeError) return json({ received: true, duplicate: true }, 200, h)

    const event = JSON.parse(raw) as { type?: string; data?: { order?: { order_id?: string }; payment?: { payment_status?: string } } }
    const orderId = String(event?.data?.order?.order_id || '').trim()
    if (!/^rwash_[A-Za-z0-9_-]+$/.test(orderId)) return json({ received: true }, 200, h)

    const paid = event?.type === 'PAYMENT_SUCCESS' || String(event?.data?.payment?.payment_status || '').toUpperCase() === 'SUCCESS'
    const failed = !paid && (event?.type === 'PAYMENT_FAILED' || event?.type === 'PAYMENT_USER_DROPPED')
    if (!paid && !failed) return json({ received: true }, 200, h)

    const { error } = await supabase.from('bookings').update({
      payment_status: paid ? 'paid' : 'failed',
      payment_reference: paid ? orderId : null,
      sync_updated_at: new Date().toISOString(),
    }).eq('cashfree_order_id', orderId)
    if (error) return json({ error: 'booking_update_failed' }, 500, h)

    await supabase.from('admin_audit_log').insert({
      actor: null, action: paid ? 'payment_success' : 'payment_failed', target_type: 'booking',
      target_id: orderId, metadata: { provider: 'cashfree', event: event?.type || null }, source: 'webhook',
    })

    return json({ received: true }, 200, h)
  } catch {
    return json({ error: 'webhook_error' }, 500, h)
  }
})
