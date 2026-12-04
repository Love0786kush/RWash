import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://localhost:5174', 'https://rwash.com', 'https://www.rwash.com', 'https://rwash.in', 'https://www.rwash.in']
const allowed = (o: string | null) => {
  if (!o) return true
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...extra].includes(o)
}
const headers = (o: string | null) => {
  const h: Record<string, string> = { Vary: 'Origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }
  if (o && allowed(o)) h['Access-Control-Allow-Origin'] = o
  h['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  h['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  return h
}
const json = (b: object, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json', ...h } })
const env = (n: string) => { const v = Deno.env.get(n)?.trim(); if (!v) throw new Error('missing_secret'); return v }
const base = () => (Deno.env.get('CASHFREE_ENV') || 'sandbox').toLowerCase() === 'production' ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com'
const cfHeaders = () => ({ 'Content-Type': 'application/json', 'x-client-id': env('CASHFREE_APP_ID'), 'x-client-secret': env('CASHFREE_SECRET_KEY'), 'x-api-version': '2023-08-01' })

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin'); const h = headers(origin)
  if (req.method === 'OPTIONS') return new Response(null, { headers: h })
  if (!allowed(origin)) return json({ error: 'forbidden_origin' }, 403, h)
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, h)

  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'unauthorized' }, 401, h)
    const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: auth, error: authError } = await supabase.auth.getUser(token)
    if (authError || !auth.user) return json({ error: 'unauthorized' }, 401, h)

    const { data: rl, error: rlError } = await supabase.rpc('check_rate_limit', { p_key: `cashfree:order:${auth.user.id}`, p_max: 10, p_window_seconds: 600 })
    if (rlError || rl === false) return json({ error: 'too_many_requests' }, 429, h)

    const body = await req.json().catch(() => ({}))
    const bookingId = String(body.bookingId || '').trim()
    if (!/^BK-[A-Z0-9]{8}$/.test(bookingId)) return json({ error: 'invalid_booking' }, 400, h)

    const { data: owned } = await supabase.from('customers').select('id').or(`user_id.eq.${auth.user.id},profile_id.eq.${auth.user.id}`)
    const ids = (owned || []).map((r: any) => r.id)
    if (!ids.length) return json({ error: 'no_customer_profile' }, 403, h)

    const { data: booking, error: bError } = await supabase.from('bookings')
      .select('client_id, price_breakdown, customer_name, customer_phone, customer_email')
      .eq('client_id', bookingId).in('customer_id', ids).maybeSingle()
    if (bError || !booking) return json({ error: 'booking_not_found' }, 404, h)

    const amount = Number(booking.price_breakdown?.total ?? 0)
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return json({ error: 'invalid_amount' }, 400, h)
    const phone = String(booking.customer_phone || auth.user.phone || '').replace(/\D/g, '').slice(-10)
    const email = String(booking.customer_email || auth.user.email || '').trim()
    if (phone.length !== 10 || !email) return json({ error: 'invalid_customer' }, 400, h)

    const orderId = `rwash_${bookingId.replace(/[^A-Za-z0-9_-]/g, '')}_${Date.now().toString(36)}`.slice(0, 48)
    const returnUrl = (Deno.env.get('PUBLIC_WEB_ORIGIN') || 'https://rwash.com').trim().replace(/\/$/, '') + '/payment/status'
    const cf = await fetch(`${base()}/pg/orders`, {
      method: 'POST', headers: cfHeaders(),
      body: JSON.stringify({
        order_id: orderId, order_amount: amount.toFixed(2), order_currency: 'INR',
        customer_details: { customer_id: auth.user.id, customer_name: String(booking.customer_name || 'RWash Customer').slice(0, 100), customer_email: email.slice(0, 120), customer_phone: phone },
        order_meta: { return_url: returnUrl },
      }),
    })
    if (!cf.ok) return json({ error: 'order_create_failed' }, 502, h)
    const cfOrder = await cf.json().catch(() => ({}))
    if (!cfOrder.payment_session_id) return json({ error: 'missing_payment_session' }, 502, h)

    const { error: updateError } = await supabase.from('bookings').update({
      payment_status: 'pending', payment_method: 'Cashfree', payment_amount: amount,
      payment_currency: 'INR', cashfree_order_id: orderId,
    }).eq('client_id', bookingId).in('customer_id', ids)
    if (updateError) return json({ error: 'booking_update_failed' }, 500, h)

    return json({ orderId, paymentSessionId: cfOrder.payment_session_id, amount, currency: 'INR' }, 200, h)
  } catch {
    return json({ error: 'server_error' }, 500, h)
  }
})
