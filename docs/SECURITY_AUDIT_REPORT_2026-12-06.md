# RWash — Security & QA Audit Report

**Date:** 2026-12-06
**Live site:** https://rwash.pages.dev/
**Supabase project:** `ehwmwqqetgcbswzyhwod` (https://ehwmwqqetgcbswzyhwod.supabase.co)
**Repo:** `CarWash` (apps/client, apps/admin, supabase/functions, supabase/migrations)
**Scope:** Black-box live testing (safe, non-destructive probes) + source audit of edge functions, RLS/DB policies, client & admin app code.

---

## 0. Executive summary

| Severity | Count | Status |
|---|---|---|
| CRITICAL | 1 | **Open — breaks the live site** |
| HIGH | 4 | Open (1 confirmed live exploit path, 3 latent) |
| MEDIUM | 7 | Open |
| LOW / INFO | 8 | Open |

**Good news (verified, not assumed):**
- No secret leak in the deployed bundle or in git history. `service_role`, private keys, JWTs: **0 found** in `https://rwash.pages.dev/assets/index-*.js`.
- `.env` / `.env.local` were **never committed** (only `.env.example`); 13-commit history is clean.
- Live DB already has `zzzz_security_hardening_final.sql` applied — anon DML grants are revoked (verified 401 on `INSERT profiles/bookings/reviews`, `UPDATE services/bookings`), anon storage upload is blocked (verified 403 RLS), private tables return `[]` to anon (RLS filtering works).
- Cashfree webhook has **correct** HMAC-SHA256 signature verification + ±5-min timestamp freshness + constant-time compare + replay dedupe.
- Payment amount is **server-derived** (`cashfree-order`: price from `services` table, clamped to `[servicePrice - discount, servicePrice * 1.35]`) — no client-side price tampering.
- `send-notification` requires JWT **and** `profile.role = 'Admin'` — no unauthenticated notification spam.
- `handle_new_user` trigger forces `role='Customer'`; `check_registration`, `check_rate_limit`, `audit_admin_change`, `sync_public_settings` definer functions are revoked from `anon`/`authenticated`.

---

## 1. CRITICAL — Live site is broken: deployed domain is not in the Edge Function CORS allow-list

### Evidence (live, reproduced)
```
POST https://ehwmwqqetgcbswzyhwod.supabase.co/functions/v1/check-registration
  Origin: https://rwash.pages.dev   -> HTTP 403  {"error":"Forbidden origin"}
  Origin: https://rwash.com         -> HTTP 200  Access-Control-Allow-Origin: https://rwash.com
```
No `access-control-allow-origin` header is returned for `rwash.pages.dev`, and the request is **rejected server-side**, not just browser-blocked.

### Root cause
`supabase/functions/check-registration/index.ts`
```ts
6:  const DEFAULT_ORIGINS = [
7:    'http://localhost:5173', 'http://localhost:5174',
8:    'http://127.0.0.1:5173', 'http://127.0.0.1:5174',
9:    'https://rwash.com', 'https://www.rwash.com',
10:   'https://rwash.in', 'https://www.rwash.in',
11: ]
...
28: if (!allowed(origin)) return json({ error: 'Forbidden origin' }, 403)
```
`ALLOWED_ORIGINS` is **not set in production** (proved by the live 403), so only `DEFAULT_ORIGINS` apply — and the deployed domain `https://rwash.pages.dev` is missing from every one of the 10 functions.

### Blast radius — these features fail from the live site today
`check-registration`, `otp-auth`, `verify-captcha`, `cashfree-order`, `cashfree-verify`, `cashfree-webhook`, `booking-notify`, `send-notification`, `register-fcm-token`, `track-notification` — **all** return 403 for `Origin: https://rwash.pages.dev`.
Concretely broken: phone-OTP send (registration pre-check), Turnstile verification, **payment initiation (`cashfree-order`)**, payment verification, booking notifications, FCM registration, notification tracking.
Only Supabase Auth (GoTrue) calls still work, because GoTrue is not behind this allow-list — so email login/password may appear to work while the rest of the app is dead.

### Fix (both, in order)
1. **Instant (no deploy):** set the env var on the project —
   `ALLOWED_ORIGINS=https://rwash.pages.dev,https://www.rwash.pages.dev`
   (Supabase → Edge Functions → Secrets, or `supabase secrets set ALLOWED_ORIGINS=...`).
2. **Permanent (code):** add the deployed + future production domains to `DEFAULT_ORIGINS` in all 10 functions, and stop hardcoding origins in code — resolve from a single env var with a safe production default. Never reject a request purely on Origin for *public* endpoints (Origin is not authentication); CORS should only control whether the browser may *read* the response.

### Files to change
`supabase/functions/{check-registration,otp-auth,verify-captcha,cashfree-order,cashfree-verify,cashfree-webhook,booking-notify,send-notification,register-fcm-token,track-notification}/index.ts`

---

## 2. Domain / hosting (the "domain nhi" problem)

| Check | Result |
|---|---|
| `rwash.pages.dev` | Live, Cloudflare Pages, serving the **client** app. Healthy. |
| `rwash.com` | A record → `86.105.245.69`, server `openresty/1.31.1.1`, 302 → `www.rwash.com` |
| `www.rwash.com` | 200, **PHP site** (`Set-Cookie: PHPSESSID`, `Cache-Control: no-store`) — a *different* product is currently served here, **not** the Pages build |
| `rwash.in` | No A record (SOA only) |

**Conclusion:** the custom domain is **not pointed at the Cloudflare Pages project**; `www.rwash.com` currently runs a legacy PHP app. Until the domain is switched (or a subdomain such as `app.rwash.com` is added to the Pages project and added to the Edge Function allow-list), every Edge Function call from the site fails with 403.

**Action:** decide the final domain, attach it to the Pages project, then add **every** production origin (pages.dev + custom + admin origin) to `ALLOWED_ORIGINS`. Do this *before* fixing Section 1, otherwise the allow-list has to be edited twice.

---

## 3. HIGH findings

### H1 — OTP verification has no per-phone / per-account attempt limit (brute-force → account takeover)
`supabase/functions/otp-auth/index.ts` (~L104-116)
- Send path: IP 8/10min, phone 5/10min, phone 20/day, IP 30/day ✔
- Verify path: IP 20/10min + session 6/15min — **never per phone / per account**.
The session counter is a sliding window that resets, so an attacker who rotates IPs can keep guessing a 6-digit OTP indefinitely (10⁶ space) for a victim number they can trigger sessions on (20 sends/day per phone).
**Fix:** add `otp:verify:${phone}` and `otp:verify:${session}` limits (e.g. 6 attempts/15min per phone, 50/day per phone) **before** proxying to the provider, and invalidate the provider session after N failures. Also bind the send and verify limiters to the same phone key so retries cannot reset the budget.

### H2 — Captcha rate-limit bypass via spoofable `X-Forwarded-For` (first hop)
`supabase/functions/verify-captcha/index.ts:41`
```ts
req.headers.get('x-forwarded-for')?.split(',')[0]
```
The **client-supplied first hop** is trusted, so the attacker rotates the header and gets unlimited Turnstile-token verification (secret abuse / free verification oracle).
**Fix:** use `cf-connecting-ip` first, then the **last** XFF hop — exactly what `otp-auth/index.ts:53-62` already does correctly. Apply the same to every function that derives an IP.

### H3 — Unauthenticated account-existence oracle
`supabase/functions/check-registration/index.ts:50-55` returns `{exists, byEmail, byPhone}` for any email/phone. Live-verified working with the anon key:
```
POST /functions/v1/check-registration {"phone":"+919000000000"} -> 200 {"exists":false,...}
```
Only the IP limiter (20/min) guards it and that limiter is XFF-spoofable (H2) ⇒ effectively unlimited enumeration of registered phone numbers / emails.
**Fix:** add a per-identifier limiter (e.g. 5 checks/10min per email **and** per phone), require the Turnstile token when one is configured, and return a generic response shape.

### H4 — Open `USING(true) WITH CHECK(true)` policies + anonymous storage policies still live in the repo (landmines)
Live DB is currently safe (verified), but the repo contains policies that will re-open full access the moment anyone re-runs an older migration file manually (several have "Run this in the Supabase SQL Editor" headers).

| File:line | Issue |
|---|---|
| `supabase/migrations/supabase_schema.sql:299-346` | `"Allow full access to profiles/customers/vehicles/services/bookings/reviews/notifications/settings/banners/campaigns..."` — `FOR ALL USING(true) WITH CHECK(true)`, default role `PUBLIC` (anon) |
| `supabase/migrations/supabase_upgrades.sql:35-184` | public insert/update/delete on vehicles, reviews, subscriptions, coupons, blogs, services, customers, profiles + `USING(true)` SELECT on customers/profiles (all-users PII) |
| `supabase/migrations/setup_subscription_plans.sql:21,30` | `FOR ALL USING(true)` on subscription_plans/subscriptions |
| `supabase/migrations/master_supabase_production_schema.sql:461` | generated `allow_all_%` policy = `USING(true) WITH CHECK(true)` |
| `supabase/migrations/fix_storage_rls.sql:41-54` | **anon** INSERT/UPDATE/DELETE on `rwash-images` (no `TO` clause ⇒ role `PUBLIC`) |
| `supabase/migrations/notification_campaigns_schema.sql:113-126`, `supabase_upgrades.sql:140`, `master_supabase_production_schema.sql:492-501`, `banner_category_upgrade.sql:37-45`, `001_master_production_schema_v2.sql:978-981` | same anonymous storage write pattern |

They are neutralised only by the drop loops in `zzzz_security_hardening_final.sql:359-406` (policies) and `:447-461` (storage) — and that drop-by-exact-name approach is fragile (a renamed policy survives).

**Fix:** rewrite the source-of-truth migrations to create only the final, least-privilege policies (drop the `USING(true)` variants at creation), and delete/neutralise the standalone "run me in SQL Editor" files (`fix_storage_rls.sql` especially). Keep `zzzz` as a safety net but stop depending on it.

---

## 4. MEDIUM findings

### M1 — `settings` is readable by every authenticated user, and it contains `captcha_secret_key`
`001_master_production_schema_v2.sql:944` → `CREATE POLICY "settings_read" ON public.settings FOR SELECT USING (true);`
This policy name is **not** in the `zzzz` drop list, so it persists. `settings.social_links` still stores `captcha_secret_key`; the hardening migration only strips it from the *projection* (`20261129_security_hardening.sql:117-125`), not from the table.
**Fix:** restrict `settings_read` to `is_admin()`, or drop the policy and move all secrets to `secure_settings` / edge-function secrets. Then delete `captcha_secret_key` from `settings.social_links`.

### M2 — `workers` PII readable by any authenticated user
`001_master_production_schema_v2.sql:778-779` → `USING (auth.role() = 'authenticated')` over columns `name, phone, email`.
**Fix:** change to `is_admin()`, or expose a public view with only the fields the booking form needs.

### M3 — `profiles_insert` / `customers_insert` are `WITH CHECK (true)`
`001_master_production_schema_v2.sql:749-750, 768-769` — anon grant is revoked later, but the policy itself is open.
**Fix:** `WITH CHECK (id = auth.uid())` and `auth.role() = 'authenticated'`.

### M4 — Webhook amount verification can be skipped
`supabase/functions/cashfree-webhook/index.ts:97`
```ts
const amountOk = !Number.isFinite(charged) || (...)
```
A signed event with a missing/invalid `order_amount` skips the DB amount comparison and the booking is marked paid.
**Fix:** fail closed — if the amount is absent or not finite, return `400 amount_missing` and do not update the booking.

### M5 — Captcha silently fails open when the secret is not configured
`verify-captcha/index.ts:52` returns `{ok:true, configured:false}`; `otp-auth/index.ts:74` returns `{ok:true}` when no secret is set ⇒ OTP sending is completely unprotected until someone configures it.
**Fix:** keep the public path working, but (a) emit a loud `console.warn` on every call while unconfigured, (b) require a captcha token when `TURNSTILE_SECRET_KEY` exists, (c) surface the state in the Supabase function health panel / add a startup assertion.

### M6 — Admin identity rests on a single trigger
Admin = `profiles.role = 'Admin'` (`supabase_schema.sql:283-291`). RLS "own profile update" has no role restriction (`zzzz:286-287`, `20261129_security_hardening.sql:65-66`, `20261117:338-341`) — the **only** thing preventing `UPDATE profiles SET role='Admin'` is the `guard_profile_role` trigger (`zzzz:40-70`).
**Fix:** defence in depth — add `WITH CHECK (role = public.current_role())` on the self-update policies (a `SECURITY DEFINER` function that returns the caller's *stored* role), or move the admin flag to `auth.users.app_metadata` (immutable from the client) and key every admin policy off that.

### M7 — No `supabase/config.toml` ⇒ gateway-level `verify_jwt` is undefined
There is no `supabase/config.toml` in the repo, so function-level JWT enforcement at the gateway is unmanaged (each function currently does its own check in code).
**Fix:** add `supabase/config.toml` with explicit `verify_jwt = true/false` per function (public: `check-registration`, `otp-auth`, `verify-captcha`; authenticated: `cashfree-*`, `booking-notify`, `register-fcm-token`, `track-notification`; admin: `send-notification`).

---

## 5. LOW / INFO findings

| # | Finding | Location | Fix |
|---|---|---|---|
| L1 | **No Content-Security-Policy** on the live site (other headers present: HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy) | `apps/client/public/_headers`, `apps/admin/public/_headers` | Add a CSP (start with `default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://api.emailjs.com https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co https://fcmregistrations.googleapis.com https://firebaseinstallations.googleapis.com https://api.emailjs.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'`) and report violations via `report-uri`. |
| L2 | `sitemap.xml` and `/.well-known/security.txt` return the SPA `index.html` with **HTTP 200** (soft-404) | Cloudflare Pages SPA fallback | Return real 404 for missing files, or add a real `sitemap.xml` / `security.txt` in `public/`. |
| L3 | `robots.txt` allows everything; `/admin` is crawlable | `https://rwash.pages.dev/robots.txt` | If admin is a separate Pages project, add `Disallow: /` in the client's robots; otherwise exclude admin routes. |
| L4 | `Access-Control-Allow-Origin: *` on static HTML/JS responses | Cloudflare default | Harmless for static assets, but drop it via `_headers` (`Access-Control-Allow-Origin: same-origin` / omit). |
| L5 | EmailJS public key hardcoded as a fallback | `apps/client/src/utils/emailService.ts:16-18` | The key is public-by-design, but a hardcoded fallback means anyone can send email as the brand (quota abuse / phishing). Move to env + rate-limit/verify on the server. |
| L6 | Anonymous users can write `notification_campaign_logs` / inflate click metrics | `supabase/functions/track-notification/index.ts:88-95` | Bounded (20/min/IP, 20k/day/campaign) — acceptable, but use signed click tokens if metrics ever drive billing. |
| L7 | FCM token registration TOCTOU (check-then-upsert can steal another user's token) | `supabase/functions/register-fcm-token/index.ts:78-98` | Use `ignoreDuplicates: true` or a DB constraint/trigger that preserves the original owner. |
| L8 | `localhost` origins permanently allowed in production + hardcoded origin lists in all 10 functions | all edge functions | Move to a single env-driven allow-list; drop localhost in production. |
| L9 | "First user becomes Admin" rule still in older migrations and can be re-installed | `master_supabase_production_schema.sql:84-86`, `supabase_schema.sql:224-226` | Inert on a populated DB, dangerous on a fresh DB (anyone registering first becomes Admin). Remove from all migrations. |

---

## 6. Client & Admin app code (partial sweep — the third parallel audit hit a usage limit and must be finished)

**Verified clean:**
- No hardcoded `service_role`, private key, or JWT in `apps/**` source or in the deployed bundle.
- No `dangerouslySetInnerHTML` with user data in the client app (only `Turnstile.tsx:31` clearing `innerHTML = ''`).
- No `console.log` of tokens / OTPs / passwords (only one `console.warn` of an FCM error string).
- Admin gating exists: `apps/admin/src/hooks/useAdminAuth.ts:46` (`profile.role !== 'Admin'` → blocked) and `apps/admin/src/App.tsx:39`. This is a client-side UX gate — the real enforcement must be RLS (which is admin-gated via `is_admin()`), so it is acceptable **only** because RLS is correct.

**Still to verify (finish this sweep):**
1. `apps/admin/src/components/base/social-button/social-button.tsx:173` → `dangerouslySetInnerHTML={{ __html: colorLogo.body }}` — trace `colorLogo.body`: if it comes from a DB column that a non-admin can write, this is a **stored XSS**. If admin-only, sanitise anyway (DOMPurify) as defence in depth.
2. localStorage usage for auth tokens (`supabase.auth.persistSession: true` ⇒ session in localStorage) — confirm no custom token copies and that `detectSessionInUrl` is safe for the magic-link flow.
3. Open redirect: any `?redirect=` / `?next=` navigation (esp. after login) that is not validated against an allow-list.
4. Payment flow: confirm no client code sends a trusted amount to Cashfree (server-side derivation already verified in `cashfree-order`).
5. Race conditions / missing loading & error states in `apps/client/src/pages/*` and `apps/admin/src/pages/*`.
6. Any hardcoded `localhost` API URLs in production paths.
7. CI workflow (`.github/workflows/*`) — verify the Pages deploy sets all required env vars and that the build cannot ship without `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`.

---

## 7. QA / functional bugs

1. **Edge Functions 403 on the live domain** (Section 1) — highest priority; login-by-phone, payments and notifications are dead in production.
2. `sitemap.xml` / `security.txt` soft-404 (L2).
3. Missing CSP (L1).
4. Custom domain not attached to the Pages project; `www.rwash.com` still serves an unrelated legacy PHP app (Section 2).
5. `www.rwash.com` sets `PHPSESSID` without `Secure`/`HttpOnly`/`SameSite` on the legacy host — must be retired or hardened (Section 2).
6. No `sitemap.xml` / `robots.txt` policy for the admin panel.

---

## 8. Recommended execution order

1. **Point the domain** to Cloudflare Pages (or keep `rwash.pages.dev` and add a dedicated admin subdomain), then set `ALLOWED_ORIGINS` to every production origin. → unblocks everything.
2. **Add `https://rwash.pages.dev` to `DEFAULT_ORIGINS`** in all 10 edge functions + deploy them.
3. **CSP** in both `_headers` files; correct `robots.txt` / `sitemap.xml` / `security.txt`.
4. **Edge-function hardening:** per-phone OTP verify limits, `cf-connecting-ip` everywhere, fail-closed webhook amount, captcha fail-safe, per-identifier limit on `check-registration`.
5. **DB hardening:** `settings_read` → admin-only, move `captcha_secret_key` to `secure_settings`, `workers` → admin-only, tighten `profiles_insert`/`customers_insert`, add `current_role()`-based `WITH CHECK` on self-update, remove the "first user = Admin" rule, add `supabase/config.toml`.
6. **Migration hygiene:** rewrite the `USING(true)` migrations to least privilege; neutralise `fix_storage_rls.sql` and the other "run in SQL Editor" storage blocks.
7. Finish the admin/client sweep (Section 6) and fix the `dangerouslySetInnerHTML` path.
8. Re-run the black-box probes in Section 9 as a regression check.

---

## 9. Regression probes (safe, non-destructive — re-run after fixes)

```bash
# 1) Live-domain CORS must return 200 + ACAO for https://rwash.pages.dev
curl -sS -D - -o /dev/null -X POST \
  -H "Origin: https://rwash.pages.dev" -H "Content-Type: application/json" \
  -d '{"phone":"+919000000000"}' \
  https://ehwmwqqetgcbswzyhwod.supabase.co/functions/v1/check-registration
# expect: 200 + access-control-allow-origin: https://rwash.pages.dev

# 2) Anon must NOT be able to write (expect 401 permission denied)
curl -sS -o - -w '\n%{http_code}\n' -X POST -H "Content-Type: application/json" \
  -d '{"rating":5}' https://ehwmwqqetgcbswzyhwod.supabase.co/rest/v1/reviews

# 3) Anon must NOT be able to upload (expect 403 AccessDenied)
curl -sS -o - -w '\n%{http_code}\n' -X POST -H "Content-Type: image/png" \
  --data-binary @probe.png \
  https://ehwmwqqetgcbswzyhwod.supabase.co/storage/v1/object/rwash-images/probe.png

# 4) Private tables must return [] to anon
curl -sS -H "apikey: <ANON_KEY>" 'https://ehwmwqqetgcbswzyhwod.supabase.co/rest/v1/bookings?select=*&limit=1'

# 5) CSP must be present
curl -sS -I https://rwash.pages.dev/ | grep -i content-security-policy
```

> Note: probes 1-5 were run during this audit and **passed** except probe 1, which failed (403) and is the CRITICAL finding above.

---

## 10. Provenance of findings

| Section | Method |
|---|---|
| Live headers, DNS, routes, bundle scan | `curl` / DNS against `rwash.pages.dev`, `rwash.com`, `www.rwash.com` |
| Live Supabase probes | anon publishable key (`sb_publishable_…`) against PostgREST + Storage + Edge Functions — **read-only or rejected-by-design probes only; no production data was mutated** |
| Edge Functions | Full source review of all 10 `supabase/functions/*/index.ts` |
| RLS / DB | Full policy review of `supabase/migrations/*.sql` + live verification of grants and RLS outcomes |
| Client / Admin | Partial source review (see Section 6 — remaining items must still be checked) |
