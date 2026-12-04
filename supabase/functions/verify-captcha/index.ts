// Verifies Cloudflare Turnstile tokens for public forms without exposing the secret.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'https://rwash.com',
  'https://www.rwash.com',
  'https://rwash.in',
  'https://www.rwash.in',
]

function allowed(origin: string | null): boolean {
  if (!origin) return true
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...configured].includes(origin)
}

function h(origin: string | null) {
  const out: Record<string, string> = { Vary: 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  if (origin && allowed(origin)) out['Access-Control-Allow-Origin'] = origin
  out['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  out['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  return out
}

function json(body: object, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin')
  const headers = h(origin)
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (!allowed(origin)) return json({ ok: false }, 403, headers)
  if (req.method !== 'POST') return json({ ok: false }, 405, headers)

  try {
    const ip = String(req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown').split(',')[0].trim().slice(0, 64)
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase.rpc('check_rate_limit', {
      p_key: `captcha:${ip}`, p_max: 12, p_window_seconds: 600,
    })
    if (error || data === false) return json({ ok: false, error: 'too_many_requests' }, 429, headers)

    const { data: row } = await supabase.from('secure_settings').select('value').eq('key', 'captcha_secret_key').maybeSingle()
    const secret = Deno.env.get('TURNSTILE_SECRET_KEY') || String(row?.value || '').trim()
    if (!secret) return json({ ok: true, configured: false }, 200, headers)

    const body = await req.json().catch(() => ({}))
    const token = String(body.token || '').trim()
    if (!token) return json({ ok: false, error: 'captcha_required' }, 403, headers)

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    })
    const result = await res.json().catch(() => ({}))
    return result.success
      ? json({ ok: true }, 200, headers)
      : json({ ok: false, error: 'captcha_failed' }, 403, headers)
  } catch {
    return json({ ok: false, error: 'verification_unavailable' }, 502, headers)
  }
})
