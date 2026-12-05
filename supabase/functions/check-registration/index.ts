// Public registration dedupe check for web + native app.
// Returns only booleans — never personal data.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DEFAULT_ORIGINS = [
  'http://localhost:5173', 'http://localhost:5174',
  'http://127.0.0.1:5173', 'http://127.0.0.1:5174',
  'https://rwash.com', 'https://www.rwash.com',
  'https://rwash.in', 'https://www.rwash.in',
]

function allowed(origin: string | null): boolean {
  if (!origin) return true
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',').map((s) => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...configured].includes(origin)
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
    const { email, phone } = await req.json()
    const cleanEmail = typeof email === 'string' ? email.trim().slice(0, 254) : ''
    const cleanPhone = typeof phone === 'string' ? phone.replace(/\D/g, '').slice(-15) : ''
    if (!cleanEmail && !cleanPhone) return json({ error: 'email or phone is required' }, 400)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )
    const ip = req.headers.get('cf-connecting-ip')?.trim()
      || req.headers.get('x-forwarded-for')?.split(',').pop()?.trim()
      || req.headers.get('x-real-ip')?.trim()
      || 'unknown'
    const limited = await supabase.rpc('check_rate_limit', {
      p_key: `register-check:${ip}`, p_max: 20, p_window_seconds: 60,
    })
    if (limited.error || limited.data === false) return json({ error: 'Too many requests' }, 429)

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
