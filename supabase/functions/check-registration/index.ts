// Public registration dedupe check for web + native app.
// Returns only booleans — never personal data.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

import { isAllowedOrigin as allowed } from '../_shared/origins.ts'

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function rateLimit(supabase: any, key: string, max: number, window: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_rate_limit', {
    p_key: key, p_max: max, p_window_seconds: window,
  })
  return !error && data !== false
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
    const body = await req.json()
    const { email, phone, captcha_token } = body ?? {}
    const cleanEmail = typeof email === 'string' ? email.trim().slice(0, 254) : ''
    const cleanPhone = typeof phone === 'string' ? phone.replace(/\D/g, '').slice(-15) : ''
    if (!cleanEmail && !cleanPhone) return json({ error: 'email or phone is required' }, 400)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )
    // H2: cf-connecting-ip first, then the LAST x-forwarded-for hop (never the
    // client-controlled first hop).
    const cfIp = req.headers.get('cf-connecting-ip')?.trim()
    const xffHops = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean)
    const ip = String(cfIp || xffHops[xffHops.length - 1] || req.headers.get('x-real-ip') || 'unknown')
      .trim().slice(0, 64)

    if (!await rateLimit(supabase, `register-check:${ip}`, 20, 60)) return json({ error: 'Too many requests' }, 429)
    // H3: per-identifier budgets — one phone/email can only be probed a few
    // times per window, regardless of how many IPs the attacker rotates.
    if (cleanPhone && !await rateLimit(supabase, `register-check:phone:${cleanPhone}`, 5, 600)) {
      return json({ error: 'Too many requests' }, 429)
    }
    if (cleanEmail && !await rateLimit(supabase, `register-check:email:${await sha256Hex(cleanEmail.toLowerCase())}`, 5, 600)) {
      return json({ error: 'Too many requests' }, 429)
    }

    // Turnstile: a supplied token is always verified (a bad token rejects the
    // request). Requiring a token is deliberately NOT enforced yet — no client
    // sends one on this path today, so requiring it would break signup.
    const token = typeof captcha_token === 'string' ? captcha_token.trim() : ''
    if (token) {
      const { data: secRow } = await supabase.from('secure_settings').select('value').eq('key', 'captcha_secret_key').maybeSingle()
      const secret = Deno.env.get('TURNSTILE_SECRET_KEY') || String(secRow?.value || '').trim()
      if (secret) {
        const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ secret, response: token, remoteip: ip }),
        })
        const result = await res.json().catch(() => ({}))
        if (!result.success) return json({ error: 'captcha_failed' }, 403)
      }
    }

    const { data, error } = await supabase.rpc('check_registration', {
      p_email: cleanEmail || null,
      p_phone: cleanPhone || null,
    })
    if (error) return json({ error: 'Check failed' }, 500)
    return json(data ?? { exists: false, byEmail: false, byPhone: false })
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }
})
