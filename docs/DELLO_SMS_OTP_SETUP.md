# Dello SMS — phone OTP setup (Supabase Auth "Send SMS" hook)

Status: complete and live. The phone OTP flow works end-to-end —
`POST /auth/v1/otp` → Supabase Auth → `send-sms` hook → Dello → the provider
accepts the message and the client shows the OTP screen for +91 7852081659.

## How it works

```
client  ── supabase.auth.signInWithOtp({ phone }) ──▶ Supabase Auth
                                                        │ (generates + stores the OTP)
                                                        ▼
                                          POST /functions/v1/send-sms   ← signed hook call
                                                        │
                                                        ▼
                                     POST <SMS_GATEWAY_URL>   ← live Dello credentials
                                                        │      (edge secrets, same ones
                                                        ▼       otp-auth-v2 uses)
                                                    user gets the SMS

client  ── supabase.auth.verifyOtp({ phone, token, type: 'sms' }) ──▶ Supabase Auth
```

Supabase Auth owns the code (it generates it, stores the hash, verifies it and
issues the session). The edge function is only the delivery pipe, so the Dello
key never reaches the browser and no OTP logic was moved out of Auth.

## What is already done

| Piece | Where | State |
| --- | --- | --- |
| Hook function | `supabase/functions/send-sms/index.ts` | deployed (`verify_jwt = false`) |
| Gateway config | `supabase/config.toml` → `[functions.send-sms]` | `verify_jwt = false` |
| Live gateway credentials | Edge secrets `SMS_GATEWAY_URL`, `SMS_GATEWAY_BODY_JSON`, `SMS_GATEWAY_HEADERS_JSON` | set — same live Dello credentials `otp-auth-v2` uses; delivery works |
| Legacy key (fallback only) | `secure_settings.dello_api_key` | the chat key; Dello rejects it with `401` |
| App name | `secure_settings.dello_app_name` | `RWash` |
| Message template | `secure_settings.dello_sms_template` | `{app}: Your verification code is {otp}. Valid for 10 minutes. Do not share it.` |
| Client | `apps/client/src/services/authService.ts` | `signInWithOtp` / `verifyOtp` + friendly error mapping |
| Hook secret | Edge Functions → `send-sms` → Secrets → `SEND_SMS_HOOK_SECRET` | set (89 chars) |
| Auth hook | Authentication → Hooks → **Send SMS** | created, ENABLED |
| Phone provider | Authentication → Providers → **Phone** | ENABLED |

The function prefers the gateway secrets (`SMS_GATEWAY_URL` + `SMS_GATEWAY_BODY_JSON`
+ `SMS_GATEWAY_HEADERS_JSON`, `{{otp}}` / `{{phone}}` are filled in). Only if those
are missing does it fall back to the edge secret `DELLO_SMS_API_KEY` and then to
`secure_settings.dello_api_key`, with the template/app name from
`secure_settings`. That fallback key is the one Dello rejects, so keep the
gateway secrets in place.

## Verification (2026-12-17)

```
POST https://ehwmwqqetgcbswzyhwod.supabase.co/auth/v1/otp  { "phone": "7852081659" }
  → 200 {}

edge log (function_logs): send-sms: message accepted by provider
edge log (function_edge_logs): POST | 200 | …/functions/v1/send-sms
auth log: action=user_confirmation_requested, provider=phone, error=null
```

In the client: “Sign in with Mobile OTP” → `7852081659` → **SEND SMS OTP** →
the screen switches to “Enter SMS OTP — Sent to +91 7852081659” with the
6-box code entry and the resend timer; no error banner.

## Credentials

The working Dello credential is the live gateway secret set (edge secrets),
shared with `otp-auth-v2`; it never leaves the edge runtime. The key pasted in
chat and stored in `secure_settings.dello_api_key` is **not** accepted by Dello:

```
POST https://dello-sms-api.onrender.com/3rdparty/v1/message   →  401 {"error":"unauthorized"}
GET  https://dello-sms-api.onrender.com/health/ready           →  200 {"status":"ok"}
```

Keys are managed in the Dello dashboard at
<https://dello-sms-web.pages.dev/> (Cloudflare Pages front end for the
`dello-sms-api.onrender.com` Spring service; sign-in is email + password, and
`/api/setup/admin` is locked to the machine that first configured the instance).
If the key ever has to be replaced, create a new one there, put it in the edge
secrets, and rotate it — the chat key should never be used again.

## Notes

- The hook verifies the standard-webhooks signature (`webhook-id`,
  `webhook-timestamp`, `webhook-signature`). Unsigned calls get `401`; with no
  `SEND_SMS_HOOK_SECRET` set the function fails closed with a clear message.
- Supabase gives the hook ~5 s; the Dello call is capped at 4 s.
- A provider failure makes the hook answer `503` (+ `Retry-After: 2`); GoTrue
  turns that into a generic `500` on `POST /auth/v1/otp`, and the client maps it
  through `describeOtpError` in `authService.ts` to a readable message such as
  “We could not send the SMS right now. Please try again in a minute.”
- `otp-auth` (OmniOTP) and `otp-auth-v2` are still deployed for the app's own
  OTP flow — `otp-auth-v2` is where the live gateway credentials come from —
  but the client login page no longer calls them: phone login now goes through
  Auth → `send-sms` → Dello.
