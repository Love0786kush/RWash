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

    const { data: rl, error: rlError } = await supabase.rpc('check_rate_limit', { p_key: `cashfree:verify:${auth.user.id}`, p_max: 20, p_window_seconds: 600 })
    if (rlError || rl === false) return json({ error: 'too_many_requests' }, 429, h)

    const body = await req.json().catch(() => ({}))
    const orderId = String(body.orderId || '').trim()
    if (!/^rwash_[A-Za-z0-9_-]+$/.test(orderId)) return json({ error: 'invalid_order' }, 400, h)

    const { data: owned } = await supabase.from('customers').select('id').or(`user_id.eq.${auth.user.id},profile_id.eq.${auth.user.id}`)
    const ids = (owned || []).map((r: any) => r.id)
    if (!ids.length) return json({ error: 'no_customer_profile' }, 403, h)

    const { data: booking, error: bError } = await supabase.from('bookings').select('client_id, payment_status').eq('cashfree_order_id', orderId).in('customer_id', ids).maybeSingle()
    if (bError || !booking) return json({ error: 'order_not_found' }, 404, h)

    const cf = await fetch(`${base()}/pg/orders/${encodeURIComponent(orderId)}`, { method: 'GET', headers: cfHeaders() })
    if (!cf.ok) return json({ error: 'order_lookup_failed' }, 502, h)
    const cfOrder = await cf.json().catch(() => ({}))
    const paid = String(cfOrder.order_status || '').toUpperCase() === 'PAID'

    if (paid) {
      const { error: updateError } = await supabase.from('bookings').update({
        payment_status: 'paid', payment_reference: orderId, sync_updated_at: new Date().toISOString(),
      }).eq('client_id', booking.client_id).in('customer_id', ids)
      if (updateError) return json({ error: 'booking_update_failed' }, 500, h)
    } else if (booking.payment_status !== 'failed') {
      await supabase.from('bookings').update({ payment_status: 'failed' }).eq('client_id', booking.client_id).in('customer_id', ids)
    }

    return json({ paid, orderStatus: cfOrder.order_status || null }, 200, h)
  } catch {
    return json({ error: 'server_error' }, 500, h)
  }
})
