// Public OTP proxy. Provider credentials stay server-side in secure_settings / Edge secrets.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

import { isAllowedOrigin } from '../_shared/origins.ts'

function headers(origin: string | null) {
  const h: Record<string, string> = {
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'",
  }
  if (origin && isAllowedOrigin(origin)) h['Access-Control-Allow-Origin'] = origin
  h['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  h['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  return h
}

function json(body: object, status = 200, h: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...h } })
}

function client() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function secureValue(supabase: any, key: string): Promise<string> {
  const { data } = await supabase.from('secure_settings').select('value').eq('key', key).maybeSingle()
  return String(data?.value || '').trim()
}

function clientIp(req: Request): string {
  // Cloudflare sets cf-connecting-ip; the platform proxy appends to x-forwarded-for.
  // Never trust the first XFF hop, which the caller controls.
  const cf = req.headers.get('cf-connecting-ip')?.trim()
  if (cf) return cf.slice(0, 64)
  const xff = req.headers.get('x-forwarded-for')
  if (xff) {
    const hops = xff.split(',').map((s) => s.trim()).filter(Boolean)
    if (hops.length) return hops[hops.length - 1].slice(0, 64)
  }
  return String(req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64)
}

async function rateLimit(supabase: any, key: string, max: number, window: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_rate_limit', {
    p_key: key, p_max: max, p_window_seconds: window,
  })
  return !error && data !== false
}

async function verifyCaptcha(supabase: any, req: Request, token: unknown): Promise<{ ok: boolean; error?: string }> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY') || await secureValue(supabase, 'captcha_secret_key')
  if (!secret) {
    // M5: fail-open is deliberate for availability, but never silently.
    console.warn('otp-auth: captcha NOT configured — send/verify requests are unprotected')
    return { ok: true } // Captcha is enabled as soon as a secret is saved in Settings.
  }
  if (typeof token !== 'string' || !token.trim()) return { ok: false, error: 'captcha_required' }

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret, response: token.trim(), remoteip: clientIp(req) }),
  })
  const result = await res.json().catch(() => ({}))
  return result.success ? { ok: true } : { ok: false, error: 'captcha_failed' }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get('Origin')
  const h = headers(origin)
  if (req.method === 'OPTIONS') return new Response(null, { headers: h })
  if (!isAllowedOrigin(origin)) return json({ error: 'forbidden_origin' }, 403, h)
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, h)

  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '').trim().toLowerCase()
    if (action !== 'send' && action !== 'verify') return json({ error: 'invalid_action' }, 400, h)

    const supabase = client()
    const ip = clientIp(req)
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10)

    if (action === 'send') {
      if (phone.length !== 10) return json({ error: 'invalid_phone' }, 400, h)
      if (!await rateLimit(supabase, `otp:send:${ip}`, 8, 600)) return json({ error: 'too_many_requests' }, 429, h)
      if (!await rateLimit(supabase, `otp:send:${phone}`, 5, 600)) return json({ error: 'too_many_requests' }, 429, h)
      if (!await rateLimit(supabase, `otp:send-day:${phone}`, 20, 86400)) return json({ error: 'too_many_requests' }, 429, h)
      if (!await rateLimit(supabase, `otp:send-day-ip:${ip}`, 30, 86400)) return json({ error: 'too_many_requests' }, 429, h)
      const captcha = await verifyCaptcha(supabase, req, body.captcha_token)
      if (!captcha.ok) return json({ error: captcha.error }, 403, h)
    } else {
      const sessionId = String(body.session_id || '').trim()
      // H1: brute-force budgets. The session limiter alone is a sliding window
      // that resets, so also cap per session per day and per phone per day —
      // rotating IPs or waiting out the window can no longer reset the budget
      // for a 6-digit code.
      if (!await rateLimit(supabase, `otp:verify:${ip}`, 20, 600)) return json({ error: 'too_many_requests' }, 429, h)
      if (sessionId && !await rateLimit(supabase, `otp:verify-session:${sessionId}`, 6, 900)) {
        return json({ error: 'too_many_requests' }, 429, h)
      }
      if (sessionId && !await rateLimit(supabase, `otp:verify-session-day:${sessionId}`, 20, 86400)) {
        return json({ error: 'too_many_requests' }, 429, h)
      }
      if (phone.length === 10) {
        if (!await rateLimit(supabase, `otp:verify-phone:${phone}`, 6, 900)) return json({ error: 'too_many_requests' }, 429, h)
        if (!await rateLimit(supabase, `otp:verify-phone-day:${phone}`, 30, 86400)) return json({ error: 'too_many_requests' }, 429, h)
      }
    }

    const apiKey = Deno.env.get('OTP_API_KEY') || await secureValue(supabase, 'omni_api_key')
    if (!apiKey) return json({ error: 'otp_unavailable' }, 502, h)
    const base = (Deno.env.get('OTP_PROVIDER_URL') || await secureValue(supabase, 'omni_api_url') || 'https://omniotp.onrender.com')
      .trim().replace(/\/$/, '')
    const appName = (await secureValue(supabase, 'omni_app_name')) || 'RWash'

    const providerBody = action === 'send'
      ? { phone: `+91${phone}`, app_name: appName }
      : {
          session_id: String(body.session_id || '').trim().slice(0, 120),
          otp: String(body.otp || '').replace(/\D/g, '').slice(0, 6),
        }

    if (action === 'verify' && (!providerBody.session_id || providerBody.otp.length !== 6)) {
      return json({ error: 'invalid_verification_request' }, 400, h)
    }

    const endpoint = `${base}/api/v1/otp/${action}`
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify(providerBody),
    })
    const result = await upstream.json().catch(() => ({}))
    console.log(`otp-auth ${action} upstream_status=${upstream.status}`)
    return json(result, upstream.status, h)
  } catch {
    console.log('otp-auth error=unknown')
    return json({ error: 'otp_unavailable' }, 502, h)
  }
})
