// Public click/open tracking for push notifications.
// The campaign id travels in the FCM `data` payload, so the app or website can
// report a click here without holding any privileged key.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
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

function allowedOrigin(origin: string | null): boolean {
  if (!origin) return true // native apps / service workers may omit Origin
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',').map((s) => s.trim()).filter(Boolean)
  return [...DEFAULT_ORIGINS, ...configured].includes(origin)
}

serve(async (req: Request) => {
  const origin = req.headers.get('Origin')
  const headers: Record<string, string> = { Vary: 'Origin', 'Content-Type': 'application/json' }
  if (origin && allowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin
  headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'

  const json = (data: object, status = 200) =>
    new Response(JSON.stringify(data), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (!allowedOrigin(origin)) return json({ error: 'Forbidden origin' }, 403)
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const { campaignId, action = 'click', platform = 'app' } = await req.json()
    if (typeof campaignId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId)) {
      return json({ error: 'Invalid campaign id' }, 400)
    }
    const cleanAction = ['click', 'open', 'dismiss'].includes(String(action)) ? String(action) : 'click'
    const cleanPlatform = ['app', 'website', 'both'].includes(String(platform))
      ? String(platform) : 'app'

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    // Optional signed-in user, never required.
    const auth = req.headers.get('Authorization')
    let userId: string | null = null
    if (auth) {
      const { data } = await supabase.auth.getUser(auth.replace('Bearer ', ''))
      if (data?.user) userId = data.user.id
    }

    const ip = req.headers.get('cf-connecting-ip')?.trim() || req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || 'unknown'
    const limited = await supabase.rpc('check_rate_limit', {
      p_key: `track:${campaignId}:${ip}`,
      p_max: 20,
      p_window_seconds: 60,
    })
    if (limited.error || limited.data === false) return json({ error: 'Too many requests' }, 429)

    const day = new Date().toISOString().slice(0, 10)
    const cap = await supabase.rpc('check_rate_limit', {
      p_key: `track:day:${campaignId}:${day}`,
      p_max: 20000,
      p_window_seconds: 86400,
    })
    if (cap.error || cap.data === false) return json({ error: 'Too many requests' }, 429)

    const dupe = await supabase.rpc('check_rate_limit', {
      p_key: `track:dupe:${campaignId}:${userId || ip}:${cleanAction}`,
      p_max: 3,
      p_window_seconds: 3600,
    })
    if (dupe.error || dupe.data === false) return json({ ok: true, duplicate: true })

    const { data: campaign } = await supabase
      .from('notification_campaigns').select('id').eq('id', campaignId).maybeSingle()
    if (!campaign) return json({ error: 'Campaign not found' }, 404)

    await supabase.from('notification_campaign_logs').insert({
      campaign_id: campaignId,
      event: 'clicked',
      platform: cleanPlatform,
      user_id: userId,
      detail: cleanAction,
    })
    const { error } = await supabase.rpc('increment_campaign_click', { p_campaign_id: campaignId })
    if (error) return json({ error: 'Could not record click' }, 500)

    return json({ ok: true })
  } catch (err) {
    return json({ error: 'Invalid request' }, 400)
  }
})
