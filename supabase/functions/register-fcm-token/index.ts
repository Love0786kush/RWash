// supabase/functions/register-fcm-token/index.ts
// Called by Android/web clients after login to register a device FCM token.
// Header: Authorization: Bearer <supabase_access_token>
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

import { isAllowedOrigin } from '../_shared/origins.ts'

function cors(origin: string | null) {
  const headers: Record<string, string> = { Vary: 'Origin' }
  if (origin && isAllowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin
  headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  return headers
}

function json(body: object, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function fail(message: string, status: number, headers: Record<string, string>) {
  return json({ error: message }, status, headers)
}

serve(async (req: Request) => {
  const origin = req.headers.get('Origin')
  const headers = cors(origin)
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (!isAllowedOrigin(origin)) return fail('Forbidden origin', 403, headers)
  if (req.method !== 'POST') return fail('Method not allowed', 405, headers)

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return fail('Unauthorized', 401, headers)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return fail('Unauthorized', 401, headers)

    const limited = await supabase.rpc('check_rate_limit', {
      p_key: 'fcm:' + user.id,
      p_max: 20,
      p_window_seconds: 60,
    })
    if (limited.error || limited.data === false) return fail('Too many requests', 429, headers)

    const body = await req.json()
    const { fcm_token, device_type = 'android', device_model, app_version } = body
    if (typeof fcm_token !== 'string' || fcm_token.length < 20 || fcm_token.length > 4096) {
      return fail('Invalid fcm_token', 400, headers)
    }
    const device = ['android', 'ios', 'web'].includes(device_type) ? device_type : 'android'

    // A device token may only ever belong to the account that first registered it.
    const { data: existing } = await supabase
      .from('user_fcm_tokens')
      .select('user_id')
      .eq('fcm_token', fcm_token)
      .maybeSingle()
    if (existing && String(existing.user_id) !== String(user.id)) {
      return fail('Token already registered', 409, headers)
    }

    const { error: upsertError } = await supabase.from('user_fcm_tokens').upsert(
      {
        user_id: user.id,
        fcm_token,
        device_type: device,
        device_model: String(device_model || 'unknown').slice(0, 120),
        app_version: app_version ? String(app_version).slice(0, 40) : null,
        is_active: true,
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'fcm_token' }
    )
    if (upsertError) {
      console.error('register-fcm-token upsert error:', upsertError)
      return fail('Could not register token', 500, headers)
    }

    // Washer (partner app) user hai to washer_devices me bhi register karo —
    // washer pushes aur admin device test isi table se token lete hain.
    // (Partner app seedha register_washer_device RPC bhi call karta hai;
    // yeh shared endpoint se aane wale registrations ko cover karta hai.)
    const { data: staffRow } = await supabase
      .from('staff')
      .select('id')
      .eq('user_id', user.id)
      .eq('role', 'washer')
      .maybeSingle()
    if (staffRow) {
      const { error: washerDeviceError } = await supabase.from('washer_devices').upsert(
        {
          staff_id: staffRow.id,
          token: fcm_token,
          model: String(device_model || 'unknown').slice(0, 80),
          app_version: app_version ? String(app_version).slice(0, 40) : null,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'staff_id' },
      )
      if (washerDeviceError) console.error('washer device register error:', washerDeviceError)
    }

    return json({ success: true }, 200, headers)
  } catch (err) {
    console.error('register-fcm-token error:', err)
    return fail('Internal server error', 500, headers)
  }
})
