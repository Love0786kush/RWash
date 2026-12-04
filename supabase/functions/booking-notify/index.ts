// Booking confirmation + status-change push for web and Android.
// Called by admin status updates and by the website after a new booking.
// Never exposes Firebase credentials.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const PROJECT = Deno.env.get('FIREBASE_PROJECT_ID') || 'carwash-7c308'
const FCM_URL = `https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`
const DEFAULT_ORIGINS = [
  'http://localhost:5173', 'http://localhost:5174',
  'http://127.0.0.1:5173', 'http://127.0.0.1:5174',
  'https://rwash.com', 'https://www.rwash.com',
  'https://rwash.in', 'https://www.rwash.in',
]

function allowed(origin: string | null): boolean {
  if (!origin) return true
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...configured].includes(origin)
}

function b64u(value: object | ArrayBuffer): string {
  const bytes = value instanceof ArrayBuffer
    ? new Uint8Array(value)
    : new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  bytes.forEach((b) => { binary += String.fromCharCode(b) })
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

async function firebaseToken(): Promise<string> {
  const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
  if (!raw) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT')
  const account = JSON.parse(raw)
  const now = Math.floor(Date.now() / 1000)
  const input = b64u({ alg: 'RS256', typ: 'JWT' }) + '.' + b64u({
    iss: account.client_email, sub: account.client_email,
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  })
  const keyData = account.private_key.replace(/-----BEGIN PRIVATE KEY-----/, '').replace(/-----END PRIVATE KEY-----/, '').replace(/\s/g, '')
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(keyData), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input))
  const jwt = input + '.' + b64u(sig)
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const data = await res.json()
  if (!data.access_token) throw new Error('Firebase token failed')
  return data.access_token
}

serve(async (req: Request) => {
  const origin = req.headers.get('Origin')
  const headers: Record<string, string> = { Vary: 'Origin', 'Content-Type': 'application/json' }
  if (origin && allowed(origin)) headers['Access-Control-Allow-Origin'] = origin
  headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  const json = (data: object, status = 200) => new Response(JSON.stringify(data), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (!allowed(origin)) return json({ error: 'Forbidden origin' }, 403)
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const { bookingId, kind = 'status' } = await req.json()
    if (typeof bookingId !== 'string' || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      return json({ error: 'Invalid booking id' }, 400)
    }
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const limited = await supabase.rpc('check_rate_limit', { p_key: `booking-notify:${bookingId}:${ip}`, p_max: 10, p_window_seconds: 60 })
    if (limited.error || limited.data === false) return json({ error: 'Too many requests' }, 429)

    const { data: booking } = await supabase
      .from('bookings')
      .select('id,status,booking_date,booking_time,vehicle_type,client_id,customer_id,display_id,customers!bookings_customer_id_fk(user_id,name),services!bookings_service_id_fk(name)')
      .eq('id', bookingId).maybeSingle()
    if (!booking) return json({ error: 'Booking not found' }, 404)

    const userId = (booking.customers as any)?.user_id || booking.client_id
    if (!userId) return json({ success: 0, skipped: 'no user' })

    const status = String(booking.status || 'Pending')
    const service = (booking.services as any)?.name || 'Detailing Wash'
    const title = kind === 'created' ? 'Booking Confirmed' : `Booking ${status}`
    const body = kind === 'created'
      ? `${service} booked for ${booking.booking_date} at ${booking.booking_time}. We will notify you as it progresses.`
      : `Your ${service} booking (${booking.vehicle_type}) is now ${status}.`

    const { data: tokens } = await supabase
      .from('user_fcm_tokens').select('fcm_token,device_type')
      .eq('user_id', userId).eq('is_active', true)
    if (!tokens?.length) return json({ success: 0, skipped: 'no tokens' })

    const access = await firebaseToken()
    const message = {
      notification: { title, body },
      data: {
        clickAction: 'FLUTTER_NOTIFICATION_CLICK', type: 'booking',
        bookingId, booking_id: bookingId, status,
        deepLink: '/bookings', title, body,
      },
      android: { priority: 'high', notification: { sound: 'default', default_sound: true, channel_id: 'rwash_bookings', notification_priority: 'PRIORITY_MAX' } },
      webpush: { headers: { Urgency: 'high' }, notification: { icon: '/favicon.svg', badge: '/favicon.svg', body, actions: [{ action: '/bookings', title: 'My bookings' }, { action: 'dismiss', title: 'Close' }] } },
    }
    let success = 0
    for (const t of tokens) {
      try {
        const res = await fetch(FCM_URL, {
          method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: { token: t.fcm_token, ...message } }),
        })
        if (res.ok) success++
      } catch { /* ignore per-token failures */ }
    }
    return json({ success, failed: tokens.length - success })
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }
})
