// Booking confirmation + status-change push for web and Android.
// Called by admin status updates and by the website after a new booking.
// Never exposes Firebase credentials.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const PROJECT = Deno.env.get('FIREBASE_PROJECT_ID') || 'carwash-7c308'
const FCM_URL = 'https://fcm.googleapis.com/v1/projects/' + PROJECT + '/messages:send'

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'https://rwash.pages.dev', 'https://www.rwash.pages.dev', 'https://rwash-admin.pages.dev', 'https://rwash.com',
  'https://www.rwash.com',
  'https://rwash.in',
  'https://www.rwash.in',
]

function allowed(origin: string | null): boolean {
  if (!origin) return true
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',').map((s) => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...configured].includes(origin)
}

function base64Url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

async function firebaseToken(): Promise<string> {
  const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
  if (!raw) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT')
  const account = JSON.parse(raw)
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = base64Url(JSON.stringify({
    iss: account.client_email,
    sub: account.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  }))
  const unsigned = header + '.' + claims
  const pem = String(account.private_key || '')
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s/g, '')
  const keyBytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned),
  )
  const jwt = unsigned + '.' + base64Url(new Uint8Array(signature))

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!data.access_token) throw new Error('Firebase token failed')
  return data.access_token
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get('Origin')
  const headers: Record<string, string> = { Vary: 'Origin', 'Content-Type': 'application/json' }
  if (origin && allowed(origin)) headers['Access-Control-Allow-Origin'] = origin
  headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'

  const json = (data: object, status = 200) =>
    new Response(JSON.stringify(data), { status, headers })

  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (!allowed(origin)) return json({ error: 'Forbidden origin' }, 403)
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const body = await req.json().catch(() => ({}))
    const bookingId = body && body.bookingId
    const kind = body && body.kind === 'created' ? 'created' : 'status'
    if (typeof bookingId !== 'string' || !/^[0-9a-f-]{36}$/i.test(bookingId)) {
      return json({ error: 'Invalid booking id' }, 400)
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const token = String(req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
    if (!token) return json({ error: 'Unauthorized' }, 401)
    const { data: authData } = await supabase.auth.getUser(token)
    const caller = authData && authData.user
    if (!caller) return json({ error: 'Unauthorized' }, 401)

    const ip = (req.headers.get('cf-connecting-ip') || '').trim()
      || (req.headers.get('x-forwarded-for') || '').split(',').pop()!.trim()
      || 'unknown'
    const limited = await supabase.rpc('check_rate_limit', {
      p_key: 'booking-notify:' + caller.id + ':' + ip,
      p_max: 10,
      p_window_seconds: 60,
    })
    if (limited.error || limited.data === false) {
      return json({ error: 'Too many requests' }, 429)
    }

    const { data: booking } = await supabase
      .from('bookings')
      .select('id,status,booking_date,booking_time,vehicle_type,customer_id,display_id,customers!bookings_customer_id_fk(user_id,profile_id,name),services!bookings_service_id_fk(name)')
      .eq('id', bookingId)
      .maybeSingle()

    if (!booking) return json({ error: 'Booking not found' }, 404)

    const owner = booking.customers
    const isOwner = owner && (owner.user_id === caller.id || owner.profile_id === caller.id)
    let authorized = Boolean(isOwner)
    if (!authorized) {
      const { data: profile } = await supabase
        .from('profiles').select('role').eq('id', caller.id).maybeSingle()
      authorized = profile ? String(profile.role || '') === 'Admin' : false
    }
    if (!authorized) return json({ error: 'Booking not found' }, 404)

    const userId = owner && owner.user_id
    if (!userId) return json({ success: 0, skipped: 'no user' })

    const status = String(booking.status || 'Pending')
    const serviceName = (booking.services && booking.services.name) || 'Detailing Wash'
    const title = kind === 'created' ? 'Booking Confirmed' : 'Booking ' + status
    const pushBody = kind === 'created'
      ? serviceName + ' booked for ' + booking.booking_date + ' at ' + booking.booking_time + '. We will notify you as it progresses.'
      : 'Your ' + serviceName + ' booking (' + (booking.vehicle_type || 'Vehicle') + ') is now ' + status + '.'

    const { data: tokens } = await supabase
      .from('user_fcm_tokens')
      .select('fcm_token,device_type')
      .eq('user_id', userId)
      .eq('is_active', true)
    if (!tokens || !tokens.length) return json({ success: 0, skipped: 'no tokens' })

    const access = await firebaseToken()
    const message = {
      notification: { title, body: pushBody },
      data: {
        clickAction: 'FLUTTER_NOTIFICATION_CLICK',
        type: 'booking',
        bookingId,
        booking_id: bookingId,
        status,
        deepLink: '/bookings',
        title,
        body: pushBody,
      },
      android: {
        priority: 'high',
        notification: {
          sound: 'default',
          default_sound: true,
          channel_id: 'rwash_bookings_v3',
          notification_priority: 'PRIORITY_MAX',
        },
      },
      webpush: {
        headers: { Urgency: 'high' },
        notification: {
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          body: pushBody,
          actions: [
            { action: '/bookings', title: 'My bookings' },
            { action: 'dismiss', title: 'Close' },
          ],
        },
      },
    }

    let success = 0
    for (const t of tokens) {
      try {
        const res = await fetch(FCM_URL, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + access,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message: { token: t.fcm_token, ...message } }),
        })
        if (res.ok) success++
      } catch {
        // ignore per-token failures
      }
    }
    return json({ success, failed: tokens.length - success })
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }
})
