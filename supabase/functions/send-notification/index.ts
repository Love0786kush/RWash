// supabase/functions/send-notification/index.ts
// Server-side only — Firebase Admin credentials NEVER reach the frontend.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const PROJECT_ID = Deno.env.get('FIREBASE_PROJECT_ID') || 'carwash-7c308'
const FCM_URL = 'https://fcm.googleapis.com/v1/projects/' + PROJECT_ID + '/messages:send'

import { isAllowedOrigin } from '../_shared/origins.ts'

function cors(origin: string | null) {
  const headers: Record<string, string> = { Vary: 'Origin' }
  if (origin && (isAllowedOrigin(origin) || origin === 'http://127.0.0.1:5175' || origin === 'http://localhost:5175')) headers['Access-Control-Allow-Origin'] = origin
  headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type'
  headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  return headers
}

function clockFields(timezone: string, format: string) {
  const now = new Date()
  let tz = timezone
  try { new Intl.DateTimeFormat('en-IN', { timeZone: tz }) } catch { tz = 'UTC' }
  const withSeconds = !/^HH:mm$/.test(format)
  try {
    const short = new Intl.DateTimeFormat('en-IN', {
      timeZone: tz, hour: '2-digit', minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}), hour12: false,
    }).format(now)
    const twelve = new Intl.DateTimeFormat('en-IN', {
      timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
    }).format(now)
    const full = new Intl.DateTimeFormat('en-IN', {
      timeZone: tz, day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}), hour12: false,
    }).format(now)
    return { short, twelve, full, timestamp: String(now.getTime()) }
  } catch {
    const iso = now.toISOString()
    return {
      short: iso.slice(11, 19), twelve: iso.slice(11, 16),
      full: iso, timestamp: String(now.getTime()),
    }
  }
}

// Accept both admin UI shape ({ text, action_url }) and the custom payload
// shape ({ label, deep_link }) and emit one contract for the Android app.
function normalizeButtons(buttons: any[], deepLink?: string) {
  const fallback = deepLink || '/'
  const list = buttons.slice(0, 3).map((b: any) => {
    const label = String(b?.label ?? b?.text ?? '').trim()
    const raw = String(b?.action_type ?? b?.type ?? 'deeplink')
    const action_type = /dismiss|close/i.test(raw)
      ? 'dismiss'
      : /url|link_out/i.test(raw)
        ? 'url'
        : 'deeplink'
    const destination = String(b?.deep_link ?? b?.action_url ?? b?.action ?? fallback)
    const text = label || (action_type === 'dismiss' ? 'Close' : 'Open')
    return { label: text, text, action_type, deep_link: destination, action_url: destination }
  }).filter((b: any) => b.label)

  if (!list.some((b: any) => b.action_type === 'dismiss') && list.length < 3) {
    list.push({
      label: 'Close', text: 'Close', action_type: 'dismiss',
      deep_link: 'dismiss', action_url: 'dismiss',
    })
  }
  return list
}

serve(async (req: Request) => {
  const origin = req.headers.get('Origin')
  const headers = cors(origin)
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (!isAllowedOrigin(origin) && origin !== 'http://127.0.0.1:5175' && origin !== 'http://localhost:5175') {
    return new Response(JSON.stringify({ error: 'Forbidden origin' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', ...headers },
    })
  }
  const fail = (message: string, status: number) =>
    new Response(JSON.stringify({ error: message }), {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    })
  const json = (data: object) =>
    new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', ...headers },
    })

  if (req.method !== 'POST') return fail('Method not allowed', 405)

  try {
    const auth = req.headers.get('Authorization')
    if (!auth) return fail('Unauthorized', 401)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )
    const token = auth.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return fail('Unauthorized', 401)

    const { data: profile } = await supabase
      .from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (profile?.role !== 'Admin') return fail('Forbidden', 403)

    const limited = await supabase.rpc('check_rate_limit', {
      p_key: 'notify:' + user.id,
      p_max: 30,
      p_window_seconds: 60,
    })
    if (limited.error || limited.data === false) return fail('Too many requests', 429)

    const body = await req.json()
    const {
      type, userId, userIds, topic, title, body: message, imageUrl,
      deepLink, campaignId: rawCampaignId, actionButtons = [], sound = true,
      vibration = true, priority = 'High', platform = 'both',
      subtitle, liveClock = false, clockTimezone = 'Asia/Kolkata',
      clockFormat = 'HH:mm:ss', audience,
    } = body
    const campaignId = rawCampaignId ?? body.campaign_id

    if (typeof title !== 'string' || !title.trim() || title.length > 180) {
      return fail('Invalid title', 400)
    }
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return fail('Invalid message', 400)
    }
    if (imageUrl && !/^https:\/\//i.test(String(imageUrl))) return fail('Invalid image URL', 400)
    if (deepLink && String(deepLink).length > 500) return fail('Invalid deep link', 400)
    if (subtitle && (typeof subtitle !== 'string' || subtitle.length > 300)) {
      return fail('Invalid subtitle', 400)
    }

    let buttons: any[] = actionButtons
    if (typeof buttons === 'string') {
      try { buttons = JSON.parse(buttons) } catch { buttons = [] }
    }
    if (!Array.isArray(buttons)) buttons = []

    const clock = clockFields(String(clockTimezone), String(clockFormat))
    const extras: Record<string, unknown> = {
      type: 'custom',
      ...(campaignId ? { campaign_id: String(campaignId), campaignId: String(campaignId) } : {}),
      title: String(title),
      body: String(message),
      ...(subtitle ? { subtitle: String(subtitle) } : {}),
      ...(imageUrl ? { imageUrl: String(imageUrl) } : {}),
      sound: sound ? 'default' : 'false',
      playSound: sound ? 'true' : 'false',
      ...(liveClock
        ? {
            liveClock: 'true',
            digitalClock: clock.short,
            digital_clock: clock.short,
            clock12: clock.twelve,
            clockIST: clock.full,
            clockTimezone: String(clockTimezone),
            clockFormat: String(clockFormat),
            clockTimestamp: clock.timestamp,
          }
        : {}),
    }

    const ids: string[] = Array.isArray(userIds)
      ? userIds.slice(0, 500)
      : (userId ? [userId] : (Array.isArray(body.washerIds) ? body.washerIds.slice(0, 500) : []))

    let result: {
      success: number
      failed: number
      invalid: string[]
      logs: Array<{ event: 'sent' | 'failed'; token_hint: string; detail?: string }>
    }
    if (type === 'washer' || audience === 'washer' || audience === 'washers') {
      result = await sendToWashers(supabase, ids.length ? ids : null, title, message, imageUrl, deepLink, buttons, sound, vibration, priority, platform, extras)
    } else if (type === 'topic') {
      result = await sendTopic(topic || 'all_users', title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras)
    } else if (type === 'user' || (type === 'custom' && ids.length)) {
      result = await sendToUsers(supabase, ids, title, message, imageUrl, deepLink, buttons, sound, vibration, priority, platform, extras)
    } else if (type === 'broadcast' || type === 'custom') {
      result = await sendBroadcast(supabase, title, message, imageUrl, deepLink, buttons, sound, vibration, priority, platform, extras)
    } else {
      return fail('Invalid type. Use: broadcast | topic | user | custom', 400)
    }

    if (campaignId) {
      if (result.logs?.length) {
        await supabase.from('notification_campaign_logs').insert(
          result.logs.slice(0, 1000).map((log) => ({
            campaign_id: campaignId,
            event: log.event,
            platform: String(platform),
            token_hint: log.token_hint,
            detail: log.detail ?? null,
          })),
        )
      }
      await supabase.from('notification_campaigns').update({
        status: result.success > 0 ? 'Sent' : 'Failed',
        successfully_sent: result.success,
        total_targeted: result.success + result.failed,
        failed_send: result.failed,
        sent_at: new Date().toISOString(),
        error_log: result.failed > 0
          ? result.failed + ' tokens failed / ' + result.invalid.length + ' invalid tokens cleaned up'
          : null,
      }).eq('id', campaignId)
    }

    await supabase.from('admin_audit_log').insert({
      actor: user.id,
      action: 'notification_send',
      target_type: 'notification_campaign',
      target_id: campaignId ? String(campaignId) : null,
      metadata: {
        type, platform, success: result.success, failed: result.failed,
        logged: result.logs?.length ?? 0,
      },
      source: 'edge_function',
    })

    return json(result)
  } catch (err) {
    console.error('send-notification error:', err)
    return fail('Internal server error', 500)
  }
})

function applyPlatform(query: any, platform: string) {
  if (platform === 'app') return query.in('device_type', ['android', 'ios'])
  if (platform === 'website') return query.eq('device_type', 'web')
  return query
}

async function sendToUsers(
  supabase: any, ids: string[], title: string, message: string,
  imageUrl?: string, deepLink?: string, buttons: any[] = [],
  sound = true, vibration = true, priority = 'High', platform = 'both',
  extras: Record<string, unknown> = {}
) {
  if (!ids.length) return { success: 0, failed: 0, invalid: [], logs: [] }
  let query = supabase.from('user_fcm_tokens').select('fcm_token').in('user_id', ids).eq('is_active', true)
  query = applyPlatform(query, platform)
  const { data } = await query
  return sendTokens(supabase, (data || []).map((t: any) => t.fcm_token), title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras)
}

async function sendBroadcast(
  supabase: any, title: string, message: string, imageUrl?: string,
  deepLink?: string, buttons: any[] = [], sound = true,
  vibration = true, priority = 'High', platform = 'both',
  extras: Record<string, unknown> = {}
) {
  let query = supabase.from('user_fcm_tokens').select('fcm_token').eq('is_active', true)
  query = applyPlatform(query, platform)
  const { data } = await query
  const tokens = (data || []).map((t: any) => t.fcm_token)
  if (!tokens.length) {
    return sendTopic('all_users', title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras)
  }
  return sendTokens(supabase, tokens, title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras)
}

// Washer-only send: tokens washer_devices se, plus staff se linked auth user
// ke customer-table tokens (register-fcm-token dono me likhta hai). Customers
// ke tokens is path me kabhi nahi aate. staffIds null = saare washers.
async function sendToWashers(
  supabase: any, staffIds: string[] | null, title: string, message: string,
  imageUrl?: string, deepLink?: string, buttons: any[] = [],
  sound = true, vibration = true, priority = 'High', platform = 'both',
  extras: Record<string, unknown> = {}
) {
  const tokenSet = new Set<string>()

  let deviceQuery = supabase.from('washer_devices').select('token')
  if (staffIds) deviceQuery = deviceQuery.in('staff_id', staffIds)
  const { data: deviceRows } = await deviceQuery
  for (const row of deviceRows || []) {
    if (row.token) tokenSet.add(row.token)
  }

  let staffQuery = supabase.from('staff').select('user_id')
  if (staffIds) staffQuery = staffQuery.in('id', staffIds)
  const { data: staffRows } = await staffQuery
  const staffUserIds = (staffRows || []).map((r: any) => r.user_id).filter(Boolean)
  if (staffUserIds.length) {
    let userQuery = supabase.from('user_fcm_tokens').select('fcm_token').in('user_id', staffUserIds).eq('is_active', true)
    userQuery = applyPlatform(userQuery, platform)
    const { data: userRows } = await userQuery
    for (const row of userRows || []) {
      if (row.fcm_token) tokenSet.add(row.fcm_token)
    }
  }

  return sendTokens(supabase, Array.from(tokenSet), title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras, 'washer_devices')
}

async function sendTopic(
  topic: string, title: string, message: string, imageUrl?: string,
  deepLink?: string, buttons: any[] = [], sound = true,
  vibration = true, priority = 'High', extras: Record<string, unknown> = {}
) {
  const hint = 'topic:' + topic
  try {
    await fcmSend({ topic, ...payload(title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras) })
    return { success: 1, failed: 0, invalid: [], logs: [{ event: 'sent' as const, token_hint: hint }] }
  } catch (err: any) {
    return {
      success: 0, failed: 1, invalid: [],
      logs: [{ event: 'failed' as const, token_hint: hint, detail: String(err?.message || 'FCM send failed').slice(0, 300) }],
    }
  }
}

async function sendTokens(
  supabase: any, tokens: string[], title: string, message: string,
  imageUrl?: string, deepLink?: string, buttons: any[] = [],
  sound = true, vibration = true, priority = 'High',
  extras: Record<string, unknown> = {},
  invalidTable: 'user_fcm_tokens' | 'washer_devices' = 'user_fcm_tokens'
) {
  let success = 0
  let failed = 0
  const invalid: string[] = []
  const logs: Array<{ event: 'sent' | 'failed'; token_hint: string; detail?: string }> = []

  for (let i = 0; i < tokens.length; i += 500) {
    await Promise.allSettled(tokens.slice(i, i + 500).map(async (token) => {
      const token_hint = '••••' + String(token).slice(-6)
      try {
        await fcmSend({ token, ...payload(title, message, imageUrl, deepLink, buttons, sound, vibration, priority, extras) })
        success++
        logs.push({ event: 'sent', token_hint })
      } catch (err: any) {
        failed++
        const msg = err?.message || ''
        if (/UNREGISTERED|NotRegistered|NOT_FOUND/.test(msg)) invalid.push(token)
        logs.push({ event: 'failed', token_hint, detail: msg.slice(0, 300) })
      }
    }))
  }

  if (invalid.length) {
    await supabase.from('user_fcm_tokens').update({ is_active: false }).in('fcm_token', invalid)
    if (invalidTable === 'washer_devices') {
      await supabase.from('washer_devices').delete().in('token', invalid)
    }
  }
  return { success, failed, invalid, logs }
}

function payload(
  title: string, message: string, imageUrl?: string, deepLink?: string,
  buttons: Array<{
    text?: string; label?: string; action_type?: string;
    action_url?: string; deep_link?: string
  }> = [],
  sound = true, vibration = true, priority = 'High',
  extras: Record<string, unknown> = {}
) {
  const list = normalizeButtons(buttons, deepLink)
  const actions = list.map((b: any) => ({
    action: b.action_type === 'dismiss' ? 'dismiss' : b.deep_link,
    title: b.label,
  }))
  const link = deepLink || '/'
  const webLink = /^[a-z][a-z0-9+.-]*:\/\//i.test(link) ? link : undefined
  const sub = typeof extras.subtitle === 'string' ? extras.subtitle : ''
  const visibleBody = sub ? `${sub}\n${message}` : message
  return {
    notification: { title, body: message, ...(imageUrl ? { image: imageUrl } : {}) },
    data: {
      clickAction: 'FLUTTER_NOTIFICATION_CLICK',
      sentAt: new Date().toISOString(),
      ...extras,
      deepLink: link,
      actionButtons: JSON.stringify(list),
      ...(sub ? { subtitle: sub } : {}),
    },
    android: {
      priority: priority === 'High' ? 'high' : 'normal',
      notification: {
        ...(sound ? { sound: 'default', default_sound: true } : {}),
        default_vibrate_timings: vibration,
        channel_id: 'rwash_rich_fcm_channel_v3', // must exist in the app, or Android shows it silently
        notification_priority: priority === 'High' ? 'PRIORITY_MAX' : 'PRIORITY_DEFAULT',
        ...(sub ? { ticker: sub } : {}),
      },
    },
    webpush: {
      headers: { Urgency: priority === 'High' ? 'high' : 'normal' },
      notification: {
        icon: '/logo192.png',
        badge: '/badge72.png',
        ...(imageUrl ? { image: imageUrl } : {}),
        body: visibleBody,
        actions,
        vibrate: vibration ? [200, 100, 200] : undefined,
      },
      fcm_options: webLink ? { link: webLink } : {},
    },
    apns: {
      payload: {
        aps: {
          ...(sound ? { sound: 'default' } : {}),
          ...(sub ? { subtitle: sub } : {}),
          'mutable-content': 1,
        },
      },
    },
  }
}

async function fcmSend(message: object) {
  const access = await firebaseToken()
  const res = await fetch(FCM_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  })
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}))
    throw new Error(detail?.error?.message || 'FCM send failed')
  }
  return res.json()
}

async function firebaseToken(): Promise<string> {
  const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
  if (!raw) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT secret')
  const account = JSON.parse(raw)
  const now = Math.floor(Date.now() / 1000)
  const jwt = await signJwt({
    iss: account.client_email,
    sub: account.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  }, account.private_key)

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const data = await res.json()
  if (!data.access_token) throw new Error('Failed to obtain Firebase access token')
  return data.access_token
}

async function signJwt(payload: object, privateKey: string): Promise<string> {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  const input = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode(payload)
  const keyData = privateKey
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s/g, '')
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(keyData), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input))
  return input + '.' + btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}
