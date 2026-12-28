// Supabase Auth "Send SMS" hook → Dello SMS API.
//
// Supabase Auth owns the OTP (it generates the code, stores the hash and
// verifies what the user types). This hook is only the delivery pipe: Auth
// calls it with a signed payload, we forward the code to Dello over the
// server-to-server API. The Dello API key never reaches the browser.
//
// Payload (Supabase Auth, standard-webhooks signed):
//   { "user": { "phone": "+919876543210", ... }, "sms": { "otp": "123456", "phone": "+919876543210" } }
//
// Configuration (one-time, in the Supabase dashboard):
//   1. Authentication → Hooks → Send SMS → add
//      https://<project-ref>.supabase.co/functions/v1/send-sms
//      and copy the generated `v1,whsec_...` secret.
//   2. Edge Functions → send-sms → Secrets → SEND_SMS_HOOK_SECRET = <that secret>
//      (the `v1,whsec_` prefix is stripped here, both formats work).
//   3. The Dello key: edge secret DELLO_SMS_API_KEY, or the `dello_api_key`
//      row in secure_settings (both are read; the edge secret wins).

import { Webhook } from 'npm:standardwebhooks@1.0.0'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DELLO_URL = 'https://dello-sms-api.onrender.com/3rdparty/v1/message'

type SendSmsEvent = {
  user?: { phone?: string; email?: string }
  sms?: { otp?: string; phone?: string }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })

// HTTP hooks treat 2xx as success. Runtime/provider failures must therefore
// use a real error status; 503 also tells Auth that a retry is appropriate.
const fail = (message: string, httpCode = 500) => {
  console.error('send-sms:', message)
  return json(
    { error: { http_code: httpCode, message } },
    httpCode,
    httpCode === 429 || httpCode === 503 ? { 'Retry-After': '2' } : {},
  )
}

async function secureValue(key: string): Promise<string> {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return ''
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data } = await supabase.from('secure_settings').select('value').eq('key', key).maybeSingle()
  return String(data?.value || '').trim()
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json({ error: { http_code: 405, message: 'method_not_allowed' } }, 405)

  const secret = (Deno.env.get('SEND_SMS_HOOK_SECRET') || '').trim().replace(/^v1,whsec_/, '')
  if (!secret) return fail('SEND_SMS_HOOK_SECRET is not set for this function.', 500)

  const payload = await req.text()
  let event: SendSmsEvent
  try {
    event = (await new Webhook(secret).verify(payload, Object.fromEntries(req.headers))) as SendSmsEvent
  } catch {
    console.error('send-sms: signature verification failed')
    return json({ error: { http_code: 401, message: 'invalid_signature' } }, 401)
  }

  const otp = String(event?.sms?.otp || '').trim()
  // Auth strips the "+" and may hand over the number without a country code.
  const rawPhone = String(event?.sms?.phone || event?.user?.phone || '').replace(/\D/g, '')

  if (!/^[0-9]{4,8}$/.test(otp)) return fail('The hook payload needs a 4-8 digit code.', 400)
  if (!/^[1-9][0-9]{9,14}$/.test(rawPhone)) return fail('The hook payload needs a valid phone number.', 400)

  const phone = `+${rawPhone}`

  try {
    // Prefer the exact gateway contract already proven by otp-auth-v2. This
    // keeps web and Android on the same current credentials instead of the
    // legacy Dello key, which the provider now rejects with 401.
    const gatewayUrl = (Deno.env.get('SMS_GATEWAY_URL') || '').trim()
    const gatewayBody = (Deno.env.get('SMS_GATEWAY_BODY_JSON') || '').trim()
    const fill = (template: string) => template
      .replaceAll('{{otp}}', otp)
      .replaceAll('{{phone}}', phone)

    let res: Response
    let gatewayOrigin = new URL(DELLO_URL).origin
    let statusHeaders: Record<string, string> = { 'Content-Type': 'application/json' }
    if (gatewayUrl && gatewayBody) {
      const extraHeaders = JSON.parse(Deno.env.get('SMS_GATEWAY_HEADERS_JSON') || '{}') as Record<string, string>
      statusHeaders = { 'Content-Type': 'application/json', ...extraHeaders }
      gatewayOrigin = new URL(fill(gatewayUrl)).origin
      res = await fetch(fill(gatewayUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
        body: fill(gatewayBody),
        signal: AbortSignal.timeout(4000),
      })
    } else {
      // Backward-compatible fallback for environments that only have the
      // original Dello settings configured.
      const apiKey = (Deno.env.get('DELLO_SMS_API_KEY') || '').trim() || (await secureValue('dello_api_key'))
      if (!apiKey) return fail('The SMS provider API key is not configured.', 500)
      statusHeaders = { 'X-API-Key': apiKey }

      const appName = (await secureValue('dello_app_name')) || 'RWash'
      const template = (await secureValue('dello_sms_template')) ||
        '{app}: Your verification code is {otp}. Valid for 10 minutes. Do not share it.'
      const text = template.replaceAll('{otp}', otp).replaceAll('{app}', appName)

      res = await fetch(DELLO_URL, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ textMessage: { text }, phoneNumbers: [phone] }),
        signal: AbortSignal.timeout(4000),
      })
    }

    const providerText = await res.text().catch(() => '')
    let acknowledgement: Record<string, unknown> | null = null
    try {
      const parsed = providerText ? JSON.parse(providerText) : null
      if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
        acknowledgement = parsed as Record<string, unknown>
      }
    } catch { /* Some providers acknowledge with plain text. */ }

    const acknowledgementError = acknowledgement?.error ||
      (acknowledgement?.success === false ? acknowledgement?.message || 'rejected' : null) ||
      (String(acknowledgement?.status || '').toLowerCase() === 'failed' ? acknowledgement?.message || 'failed' : null)

    if (!res.ok || acknowledgementError) {
      const detail = String(acknowledgementError || providerText).slice(0, 200)
      console.error('send-sms: provider status', res.status, detail)
      return fail('The SMS provider did not accept the message. Try again in a minute.', 503)
    }

    const messageId = acknowledgement?.message_id || acknowledgement?.messageId || acknowledgement?.id ||
      (acknowledgement?.data as Record<string, unknown> | undefined)?.id
    console.log(
      'send-sms: message accepted by provider',
      `http=${res.status}`,
      `host=${gatewayUrl ? new URL(gatewayUrl).host : new URL(DELLO_URL).host}`,
      messageId ? `id=${String(messageId)}` : 'id=unavailable',
    )

    // Best-effort delivery-status lookup in the background: the Auth hook has
    // a 5s budget, so this must never delay the success response.
    if (messageId) {
      const lookup = (async () => {
        try {
          const statusRes = await fetch(
            `${gatewayOrigin}/3rdparty/v1/message/${encodeURIComponent(String(messageId))}`,
            { headers: statusHeaders, signal: AbortSignal.timeout(3000) },
          )
          const statusText = await statusRes.text().catch(() => '')
          let parsed: Record<string, any> | null = null
          try {
            const value = statusText ? JSON.parse(statusText) : null
            if (value && typeof value === 'object') parsed = value as Record<string, any>
          } catch { /* plain-text provider reply */ }
          const data = (parsed?.data && typeof parsed.data === 'object') ? parsed.data : parsed
          const deliveryStatus = data?.status || data?.delivery_status || data?.state || 'unknown'
          const deliveryError = data?.error || data?.last_error || data?.message || ''
          console.log(
            'send-sms: provider message status',
            `http=${statusRes.status}`,
            `status=${String(deliveryStatus).slice(0, 60)}`,
            deliveryError ? `error=${String(deliveryError).slice(0, 120)}` : '',
          )
        } catch (lookupErr) {
          console.log('send-sms: provider status lookup failed', String(lookupErr).slice(0, 160))
        }
      })()
      const runtime = (globalThis as any).EdgeRuntime
      if (runtime?.waitUntil) runtime.waitUntil(lookup)
      else void lookup
    }
  } catch (err) {
    console.error('send-sms: provider unreachable', String(err))
    return fail('Could not reach the SMS provider. Try again in a minute.', 503)
  }

  return json({})
})
