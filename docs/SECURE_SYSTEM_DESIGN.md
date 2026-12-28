# RWash — Secure Production System Design

> Consolidated from a full codebase review + system-design review + bug audit of
> `apps/client` (customer app), `apps/admin` (admin app), `supabase/migrations`
> and `supabase/functions`.
>
> Scope of this document: the **target architecture**, the **security model**
> (trust boundaries, RLS allowlist, edge-function contract), the **client design
> system rules**, and the **implementation status** of the fixes.
>
> `apps/admin` code is owned by a separate work stream — this document defines
> the contract it must satisfy, the client app is implemented against it.

---

## 1. Architecture (as-built)

```
┌──────────── UNTRUSTED (browser) ──────────────────────────────────────────┐
│ apps/client (customer)        apps/admin (operator)                       │
│  public catalogue + auth      catalogue + bookings + campaigns             │
│  own-row data only            admin-only data                              │
└───────────────┬───────────────────────────────┬───────────────────────────┘
                │ supabase-js (publishable key)  │
                │ REST / Realtime / Storage      │  ← ALL authorization is
                ▼                                ▼     enforced server-side
┌──────────────────────────── SUPABASE (trust boundary) ────────────────────┐
│ auth      : email+password, Google OAuth, phone OTP                        │
│ postgres  : RLS enabled on every table + guard triggers                   │
│ storage   : bucket `rwash-images` (public read, owner/admin write)        │
│ functions : service-role privileged, secrets from env / secure_settings   │
└──────┬──────────────┬────────────────┬────────────────┬────────────────────┘
       ▼              ▼                ▼                ▼
  OmniOTP/Supabase  Cloudflare      Cashfree         Firebase FCM
  SMS              Turnstile        PG orders +      (service-account JWT
                                   webhook (HMAC)     minted in-function)
```

**Trust boundary rule:** the browser is *never* trusted. Client-side role checks
are UX only. Every read/write is authorized by Postgres RLS + guard triggers;
every privileged action runs in an edge function using the service role.

---

## 2. Data ownership matrix (who may read/write what)

| Table | anon | customer (own row) | admin | written by |
|---|---|---|---|---|
| `services`, `service_categories`, `banners`, `blogs`, `gallery`, `offers` | read (public catalogue) | read | all | admin |
| `subscription_plans` | read (active only) | read | all | admin |
| `reviews` | read only if `is_published` | insert own | all | customer (own booking) |
| `public_settings` | read (sanitised) | read | all | admin |
| `settings` (raw) | ❌ | ❌ | read | admin / service role |
| `profiles` | ❌ | read/write own | all | customer (own) |
| `customers` | ❌ | read/write own | all | customer (own) |
| `vehicles` | ❌ | read/write own | all | customer (own) |
| `bookings` | ❌ | read/write own | all | customer (create/cancel) |
| `subscriptions` | ❌ | read own | all | service role |
| `payments` | ❌ | ❌ (no writes) | all | Cashfree edge fn (service role) |
| `workers` | ❌ | ❌ | all | admin |
| `notifications` | ❌ | read own + broadcast | all | service role |
| `notification_campaigns`, `campaigns` | ❌ | ❌ | all | admin / service role |
| `secure_settings`, `admin_credentials`, `webhook_events` | ❌ | ❌ | service role only | service role |

> Anything not in this matrix defaults to **deny**. `public.settings`,
> `public.subscriptions`, `public.workers`, `public.payments` and the legacy
> campaign tables are explicitly revoked for `anon` in
> `supabase/migrations/zzzzz_client_security_hardening.sql`.

---

## 3. Auth & OTP flow (hardened)

```
Customer (phone)                     Client app                        Supabase
      │  phone + captcha token            │                                │
      ├───────────────────────────────►   │  verify-captcha (edge fn)      │
      │                                  ├──► Turnstile verify ───────────┤
      │                                  │◄── ok / captcha_required       │
      │                                  │                                │
      │                                  │  signInWithOtp (Supabase Auth)  │
      │                                  ├────────────────────────────────►│
      │                                  │◄────── session (JWT) ───────────┤
      │                                  │                                │
      │                                  │  verifyOtp ────────────────────►│
      │                                  │◄────── session ─────────────────┤
      │                                  │                                │
      │                                  │  on_auth_user_created trigger  │
      │                                  │◄── handle_new_user() creates    │
      │                                  │    profiles(role='Customer') +  │
      │                                  │    customers row                │
```

Rules that must hold:

1. **One session-creating path.** The client uses Supabase Auth only. The
   legacy `otp-auth` OmniOTP proxy must never be wired into the web login —
   it verifies against a provider but issues no Supabase session (dead path).
2. **Captcha is advisory only.** Turnstile is a client-side gate; it cannot
   stop SMS pumping through the Auth REST API. Abuse control for OTP must be
   enforced by Supabase Auth rate limits (enabled per project) — the hardened
   `otp-auth` rate tiers protect a path the app does not use.
3. **The signup flow creates a session before the password step.** The app
   therefore publishes `sessionStorage['signup_flow_active']` while inside the
   signup screens, and every auth guard (route guard + `AppContent` redirect +
   `ClientLogin` effect) honours it. Without the flag, the email-OTP step
   bounces the user to `/setup-profile` and the password is never set.
4. **Profile writes are fill-only.** `authService.syncUserProfile()` may only
   fill *blank* fields on an existing row. It runs on every session restore, so
   an upsert would silently revert user-edited name/phone/avatar.

---

## 4. Payment flow

```
client ─► cashfree-order (JWT + ownership)  ─► Cashfree /pg/orders
            amount derived SERVER-side from services.price (×1.35 ceiling, ₹2L cap)
            booking.payment_amount stored
Cashfree checkout ─► client ─► cashfree-verify (JWT + ownership)
                             └► GET order, currency + amount (±0.01) re-checked
Cashfree ─► cashfree-webhook ─► HMAC-SHA256(timestamp + raw body), constant-time
                                 compare, ±5 min replay window, idempotency table
```

Rules:
- The **only** authority for "paid" is the server (verify + webhook). The
  client may never write `payment_status`.
- Amount is always re-derived server-side; a client-supplied total may only be
  ≤35% above catalogue price and is never the source of truth.
- The webhook must reject a payload whose amount is absent/non-numeric
  (currently skipped — see backlog §8).
- `payments` rows are service-role/admin only; customers cannot insert.

---

## 5. RLS engineering rules

1. **RLS enabled on every table** in `public` (re-asserted by the hardening
   migration, not by individual files).
2. **Guard triggers own the invariants** that policies cannot express
   (booking status/payment/price, customer counters, subscription fields).
   A policy alone is never the only defence for money/status fields.
3. **Policy allowlist, not deny-list.** Legacy migrations create open policies;
   the final hardening migration drops them by pattern. Anything whose name
   does not match the known open-policy patterns must be closed explicitly
   (that is why `settings_read`, `workers_authenticated`,
   `Allow public select on subscriptions` and `payments_insert` are handled in
   `zzzzz_client_security_hardening.sql`).
4. **Never paste SQL into the Supabase dashboard.** The migration pipeline is
   the only supported path — a manual run of a legacy file after the hardening
   file re-opens anonymous full access.
5. **Migration ordering** is part of the design: hardening files sort last
   (`zzzz_…`, `zzzzz_…`). A new hardening file must sort after the previous one.
6. Prefer `TO authenticated` over `auth.role() = 'authenticated'` (deprecated,
   and it silently passes for anonymous sign-ins).

---

## 6. Edge function contract

| Function | Auth required | Rate limit | Notes |
|---|---|---|---|
| `verify-captcha` | no | 12 / 10 min | fail-open if secret missing — **must fail closed** |
| `check-registration` | no | 20 / min | deliberate enumeration oracle (documented trade-off) |
| `otp-auth` | no | 4 tiers | legacy path — not wired into web login |
| `cashfree-order` | JWT + booking ownership | 10 / 10 min | amount derived server-side |
| `cashfree-verify` | JWT + ownership | 10 / 10 min | amount + currency re-checked |
| `cashfree-webhook` | HMAC signature | — | constant-time compare, replay window |
| `booking-notify` | JWT + owner/admin | 10 / min | |
| `register-fcm-token` | JWT | 20 / min | refuses tokens owned by another account |
| `send-notification` | admin | 30 / min | |
| `track-notification` | no | 20/min, 20k/day | unauthenticated metric inflation (accepted) |

Mandatory properties for every function:
- No secret in code or response body; secrets from env / `secure_settings`.
- Origin allowlist (not `*`) — a missing `Origin` header must be rejected for
  state-changing public endpoints.
- `verify_jwt = true` in `supabase/config.toml` for every function that
  requires a user; a `config.toml` must exist so this is provable.
- Every admin action writes an audit row.

---

## 7. Client app design system rules

**Visual language:** one brown theme (`--theme-*` runtime tokens + Tailwind
`primary` scale), Plus Jakarta Sans / Sora, minimal surfaces, no decorative
icon noise. `slate-*`/`stone-*` are warm-overridden on purpose — keep them.

**Button loading contract (hard rule):**
> A button in a loading state shows **only a loading circle** — never an icon,
> never a spinning icon, never just changing text.

```tsx
<button disabled={loading} aria-busy={loading} className="... flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
  {loading ? (
    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
  ) : (
    <><span>Label</span><Icon className="h-4 w-4" /></>
  )}
</button>
```

- `border-current` (not a fixed colour) so the spinner inherits the button's
  text colour and stays visible on coloured backgrounds.
- Normal state may keep its leading icon; the **loading** state never does.
- Every async action must disable its trigger for the whole request
  (prevents double submit).

**Form rules**
- Validate before submit; disable submit while invalid or in flight.
- Never overwrite user input from a background refresh (see `BookingForm`
  touched-field refs).
- Surface every server-side failure — a partial write must not report success.

**Feedback**
- One toast system (`ToastContext` + `Toast` container). No second banner
  system for the same purpose.
- Inline banners are allowed only for persistent, page-level states
  (e.g. profile load failure with a Retry action).

---

## 8. Implementation status

### 8.1 Client app — implemented in this pass

| Area | Change |
|---|---|
| Dead code | Deleted 22 files: duplicate supabase clients (`.ts` + `.js`), dead firebase client, legacy auth context/hooks (`useAuth`, `useBookings`, `useServices`, `useVehicles`), `ProtectedRoute`, dead pages (`Login`, `Signup`, `Profile`, `ClientSignup`), unused `components/ui` kit, 3 duplicate OTP utils, stray `inschk.txt` |
| Imports | All modules import the single `lib/supabase` client; `ClientSignup` lazy import removed |
| Profile integrity | `syncUserProfile` is now **fill-only** (no more clobbering user-edited data on sign-in); `saveUserProfile` (duplicate writer) removed |
| Profile race | `AuthContext` uses a monotonic fetch sequence — only the latest fetch may write state; in-flight fetches are invalidated on sign-out; redundant `SIGNED_IN` sync removed (single writer path) |
| Profile errors | Fetch failures now surface as a `profileError` banner with a Retry action instead of a blank dashboard |
| Signup flow | `signup_flow_active` flag prevents the auth guards from skipping the password step (Critical) |
| Profile setup | Name/phone/email validation, double-submit guard, avatar-upload failure shown (no base64 fallback into the DB row) |
| Profile edit | `customers` update error is no longer swallowed — no more false "saved" |
| Buttons | Loading = circle spinner only, no icons, across `ClientLogin` (8), `ResetPassword` (3), `ClientSetupProfile` (1), `ClientProfile` (2), `BookingForm` (2), `ClientBookings` (1), `ClientVehicles` (2) |
| Bookings | Realtime subscription filtered by `customer_id`, event-scoped, debounced, with stale-response guard and proper channel cleanup |
| Bookings | Review insert checks the profile lookup, blocks duplicates, never writes `customer_id: null`; invoice download revokes its object URL; cancel dialog is single-flight (`isLoading` passed) |
| Secrets | EmailJS credentials removed from the bundle (env-only, graceful failure); `res.ok` is checked; unused status-email sender deleted |
| Privacy | Third-party QR service (`api.qrserver.com`) removed — UPI details are shown locally with a copy button |
| Support | WhatsApp fallback phone number removed (customers are told when no number is configured); message IDs use a counter, not `Math.random()` |
| Geo | Reverse-geocode failures show an inline note instead of a native `alert()` |
| Encoding | 14 mojibake sequences decoded (BookingForm, SupportChat, PublicAbout, ClientLogin) |
| Type safety | Local duplicate `Booking`/`Vehicle` interfaces removed in favour of `src/types` |

### 8.2 Database — migration staged (not yet applied)

`supabase/migrations/zzzzz_client_security_hardening.sql` (idempotent, sorts
after `zzzz_security_hardening_final.sql`):

1. `settings` raw table → admin-only read (kills the surviving `settings_read`
   policy that exposed legacy `social_links` / api keys).
2. `subscriptions` → anonymous read removed; customers read only their own row.
3. `workers` → staff PII restricted to admins (`workers_authenticated` removed;
   `auth.role()` usage eliminated).
4. `reviews` → public read gated by `is_published` (zzzzz had recreated it as
   `USING(true)`).
5. `payments` → customer inserts blocked (forged `status='Success'` impossible).
6. legacy `campaigns` + `notification_campaigns` → admin-only.
7. Grant hygiene: `anon` gets no access to `settings`, `subscriptions`,
   `workers`, `payments`.

> Apply with `supabase db push` only. **Do not** paste this into the SQL
> editor — that is exactly the workflow that re-opens the legacy policies.

### 8.3 Remaining server-side backlog (not client-fixable)

| Severity | Item | Location |
|---|---|---|
| High | `verify-captcha` fails **open** when no secret is configured | `supabase/functions/verify-captcha/index.ts:52` |
| High | No `supabase/config.toml` → `verify_jwt` per function is unprovable | `supabase/` |
| High | Cashfree webhook skips the amount check when the payload amount is non-numeric | `supabase/functions/cashfree-webhook/index.ts:97` |
| High | Webhook idempotency row is inserted **after** processing (duplicate-delivery race) | `cashfree-webhook` |
| Medium | `check-registration` is a user-enumeration oracle by design | `check-registration` |
| Medium | `otp-auth` allows a missing `Origin` header and has no per-phone verify cap | `otp-auth` |
| Medium | `admin_credentials.password_hash` duplicates Supabase Auth credentials | `public.admin_credentials` |
| Medium | `track-notification` allows unauthenticated metric inflation | `track-notification` |
| Low | `notification_campaign_logs` defined twice with different columns | `001_master…` vs `20261129_campaign_tracking_logs.sql` |
| Low | Two competing `settings` shapes (`business_name` vs `shop_name`) break a fresh replay | `001_master…` vs `master_supabase_production_schema.sql` |
| Low | Docs are stale: phantom "5 migrations", dead Node OTP service, Android app, `apikey`-only function examples | `README.md`, `PROJECT_ARCHITECTURE_AND_ROADMAP.md`, `docs/APP_WEB_INTEGRATION.md` |

---

## 9. Verification checklist (before every release)

```bash
# client
cd apps/client
npm run typecheck     # tsc --noEmit
npm run lint          # oxlint (warnings allowed, errors are not)
npm test              # vitest
npm run build         # vite build

# database (after applying migrations)
supabase db advisors          # security + performance advisors
supabase migration list       # confirm zzzzz… applied last
```

Manual checks:
- [ ] Signed-in customer cannot read `settings`, other customers' `subscriptions`, `workers` rows or unpublished reviews (PostgREST as `authenticated`).
- [ ] Anonymous cannot read `subscriptions`, `payments`, `settings`, `workers`.
- [ ] Customer insert into `payments` is rejected.
- [ ] Signup: email OTP → password step → setup profile completes without skipping.
- [ ] Profile edit survives sign-out/sign-in (no clobber).
- [ ] Every async button shows a circle spinner (no icon, no text-only) and cannot double-fire.

---

## 10. Code-hygiene rules (prevent the duplication that was found)

1. **Exactly one** Supabase client (`src/lib/supabase.ts`) and one Firebase
   client (`src/lib/firebase.ts`). No `.ts`/`.js` sibling modules.
2. **Exactly one** auth provider (`context/AuthContext.tsx`) and one toast
   system. No parallel legacy implementations.
3. **Exactly one** profile writer: `AuthContext.saveCompleteProfile` +
   `authService.syncUserProfile` (fill-only). The profile-edit page updates
   through the same tables but must surface errors.
4. Types live in `src/types/index.ts`; pages import them instead of declaring
   local copies.
5. Unrouted pages/hooks/components are deleted, not parked — dead code is what
   let three auth systems coexist.
6. Every async UI action: `disabled` while pending + spinner-only loading
   state + error surfaced.
