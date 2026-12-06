# Production Readiness Report — RWash / CarWash

**Date:** 2026‑12‑06
**Scope:** `apps/admin`, `apps/client`, `supabase/functions`, `supabase/migrations`, root toolchain
**Reviewed against:** type safety, build health, runtime correctness, data‑schema integrity, security posture, and maintainability.

---

## 1. Executive summary

The project is a two‑app monorepo (React 19 + Vite 8 admin panel and customer app) backed by Supabase (Postgres + RLS + Deno edge functions). The structure is sound, but before this pass it could **not be type‑checked** and contained several **latent runtime bugs** that would have surfaced only in production.

This pass:

- Restored a working type‑checking pipeline for both apps (**0 errors** now).
- Fixed **15 real correctness bugs** in admin/customer flows (wrong DB column names, invalid props, unsafe null access, legacy field fallbacks).
- Replaced a lossy hand‑written Supabase `Database` type with a complete one, which *surfaced* and let us fix several silent schema mismatches.
- Added route‑level code splitting, global error boundaries, root scripts, and a CI pipeline.
- Reduced the admin entry bundle from **1.79 MB to 345 kB** and the client entry from **841 kB to 505 kB**.

Remaining work is mostly **schema consolidation**, **dependency CVE patching**, and **documentation** — detailed in §6.

---

## 2. Verification snapshot (after fixes)

| Check | Command | Result |
|---|---|---|
| Admin typecheck | `npm run typecheck --prefix apps/admin` | ✅ 0 errors |
| Client typecheck | `npm run typecheck --prefix apps/client` | ✅ 0 errors |
| Admin build | `npm run build --prefix apps/admin` | ✅ pass, entry **345.55 kB** (gzip 108.91 kB) |
| Client build | `npm run build --prefix apps/client` | ✅ pass, entry **504.72 kB** (gzip 145.27 kB) |
| Admin tests | `npm run test --prefix apps/admin` | ✅ 16/16 across 4 files |
| Client tests | `npm run test --prefix apps/client` | ✅ 4/4 across 2 files |
| Lint (both) | `npm run lint --prefix apps/<app>` | ✅ no errors (warnings only) |
| Dependency audit | `npm audit` | ⚠️ 1 critical, 7 high, 1 moderate (transitive) |

**Before → after bundle entry size**

| App | Before | After | Gzip before → after |
|---|---|---|---|
| admin | 1,795.06 kB | 345.55 kB | 515.13 → 108.91 kB |
| client | 840.84 kB | 504.72 kB | 219.99 → 145.27 kB |

---

## 3. What was broken and what was fixed

### 3.1 Toolchain / type safety

| Issue | Root cause | Fix |
|---|---|---|
| Admin typecheck could not run (`TS5102: Option 'baseUrl' has been removed`) | TypeScript 7 removed `baseUrl`; repo was on TS 7.0.2 | Removed `baseUrl`, kept `paths` (now resolved relative to the tsconfig) in `apps/admin/tsconfig.json` |
| ~99 phantom errors inside BoardUI/React Aria components | `react-aria-components` is hoisted to the repo root, but `@types/react` existed **only** under `apps/admin/node_modules`. With `skipLibCheck`, React resolved to `any` inside RAC's `.d.ts`, collapsing render‑prop types | Added `@types/react` / `@types/react-dom` to root `devDependencies`, plus explicit `paths` mappings in the admin tsconfig as a deterministic guard |
| `CalendarDate is not assignable to DateValue` | Two copies of `@internationalized/date` (3.12.1 nested under admin, 3.12.4 at root) — nominal `#private` field mismatch | Bumped admin to `^3.12.4`, ran `npm install`, single deduped copy |
| Admin had no typecheck script | — | Added `typecheck` scripts to both apps and root (`typecheck`, `typecheck:admin`, `typecheck:client`) |
| Client `Database` type was incomplete | Only `{ Row }` was provided, so Supabase's `GenericTable` constraint failed and the entire schema degraded to `any` | Added `Insert`/`Update`/`Relationships`/`Views`/`Functions`/`Enums` and a `TableRow` mapper in `apps/admin/src/types/index.ts` |

> The improved `Database` type is what exposed the bugs in §3.2 — they were previously invisible to the compiler.

### 3.2 Runtime correctness bugs

| File | Bug | Impact | Fix |
|---|---|---|---|
| `apps/admin/src/pages/Bookings.tsx` | Inserted `notifications.message`; the schema column is `body` | Status‑update notification insert failed silently | Use `body` |
| `apps/admin/src/pages/Offers.tsx` | Inserted `notifications.message`; also inserted `customer_id: null` (column is `NOT NULL`) | Coupon notification failed / broadcast semantics impossible | Use `body`; only send when a specific customer is selected |
| `apps/admin/src/pages/Bookings.tsx` | `customer_id` passed to `.eq()` without a null guard | Invalid PostgREST filter when a booking had no customer | Guarded before the query |
| `apps/admin/src/pages/Customers.tsx` | Fallback query filtered `bookings.customer_email` — column does not exist in any migration | Dead fallback; query always errored | Removed the bogus fallback (the `customer_id` path is correct) |
| `apps/admin/src/pages/Settings.tsx` | `ColorWell` used `color=` + string `onChange`; component API is `value=` + `Color` | Theme colour pickers misbehaved / did not update | Migrated all 5 call sites to `value` + `color.toString('hex')` |
| `apps/admin/src/pages/Settings.tsx` | `compressImage` result destructured as `{ file }`; it returns a `File` | Avatar upload crashed | Use the returned `File` directly |
| `apps/admin/src/pages/Settings.tsx` | `InputBase inputDir="ltr"` — prop does not exist | Type error / ignored prop | Replaced with `dir="ltr"` |
| `apps/admin/src/pages/Offers.tsx` | Numeric `Input value={number}` | Type error / wrong controlled value | Pass `String(...)` |
| `apps/admin/src/pages/Bookings.tsx`, `Dashboard.tsx`, `Subscriptions.tsx` | Free‑form `string` status written into enum‑checked columns | Type error; risk of invalid DB status | Narrowed with explicit union casts |
| `apps/admin/src/services/bookingService.ts` | `Record<string, any>` update payload | Lost all column safety | Typed as `Partial<Booking>` |
| `apps/client/src/components/ClientHeader.tsx`, `Navbar.tsx`, `pages/ClientDashboard.tsx`, `ClientProfile.tsx` | Read `customer.image_url`, which does not exist on `Customer` (only `avatar_url`) | Broken avatar fallback path | Removed legacy `image_url` fallback |
| `apps/client/src/pages/ClientLogin.tsx` | `.catch()` on a Supabase query (thenable, not a real `Promise`) | Unhandled rejection path / type error | `.then(onFulfilled, onRejected)` |
| `apps/client/src/pages/Profile.tsx` | `user` used without a null guard | Crash if profile loads before session | Early return on `!user` |
| `apps/client/src/utils/invoiceGenerator.ts` | Invalid `InvoiceData → Record<string, unknown>` cast | Type error | Cast through `unknown` |
| `apps/client/src/utils/themeHelper.ts` | `btnText` used but absent from `ThemeColors` | Type error | Added `btnText?: string` |

### 3.3 Production hardening

- **Route‑level code splitting** in both `App.tsx` files using `React.lazy` + `Suspense` with `FullPageSpinner`. The customer landing page (`Home`) stays eager for first paint.
- **Global `ErrorBoundary`** in both apps (`src/components/ErrorBoundary.tsx`), wrapped in `main.tsx`, so a single render crash no longer blanks the app; it logs the component stack and offers Reload / Try again.
- **Root scripts**: `typecheck`, `lint`, `build`, `test` now work from the repo root.
- **CI**: `.github/workflows/ci.yml` runs install → typecheck → lint → test → build on Node 22 for pushes and PRs.
- **`engines.node >= 20`** declared at the root.

---

## 4. Architecture review (SDE‑1 lens)

### Topology

```
repo root
├─ apps/admin        React 19 + Vite 8 + BoardUI (React Aria) + Tailwind v4
├─ apps/client       React 19 + Vite 8 + Tailwind v4
├─ supabase/functions  Deno edge functions (10): otp-auth, verify-captcha, push, etc.
├─ supabase/migrations 29 SQL files (schema, RLS, hardening)
├─ netlify.toml      per-app hosting + CSP/security headers
└─ .github/workflows CI
```

### Strengths

- **Security‑minded backend.** Edge functions reviewed (`otp-auth`, `verify-captcha`) use a CORS allowlist, rate limiting, server‑side service role, and no hardcoded secrets. Only `.env.example` files are tracked; `.env*` and service‑account keys are gitignored.
- **RLS is the real authorisation boundary.** Tables have RLS enabled with `is_admin()` policies, so client‑side role checks are UX, not the security control. This is the correct posture.
- **Settings/secret separation.** `public_settings` (read‑only projection) is deliberately stripped of provider credentials; secrets live in `secure_settings` behind admin‑only RLS.
- **Hosting hardening.** Both `netlify.toml` files define strong security headers and a CSP.

### Structural risks

- **Two competing master schemas** (`001_master_production_schema_v2.sql` and `master_supabase_production_schema.sql`) with different column names.
- **`CREATE TABLE IF NOT EXISTS` drift.** `notification_campaign_logs` is defined twice with *different columns* (`status/error_message` vs `event/platform/token_hint/detail`). Whichever migration runs first wins, and the admin UI only works with the latter.
- **Manual, hand‑maintained DB types.** Acceptable for a small team, but generated types (`supabase gen types`) would eliminate this entire class of bug.
- **Large UI dependency surface.** React Aria/BoardUI delivers strong accessibility, at the cost of bundle size and type‑resolution fragility in a hoisted monorepo (now mitigated).

---

## 5. Findings by severity

| ID | Severity | Finding | Status |
|---|---|---|---|
| F1 | **High** | Conflicting master schemas + duplicate `notification_campaign_logs` definitions with `IF NOT EXISTS`. Live DB shape depends on migration order; admin tracking queries assume the newer shape. | ⚠️ Open — needs schema consolidation |
| F2 | **High** | `npm audit`: 1 critical (`websocket-driver` via Firebase), 7 high (`react-router`, `firebase`, `@grpc/grpc-js`), 1 moderate (`baseline-browser-mapping`). | ⚠️ Open — requires tested upgrades |
| F3 | **High** | Admin typecheck was completely non‑functional before this pass; type regressions could merge unnoticed. | ✅ Fixed + CI |
| F4 | **Medium** | Silent correctness bugs: wrong `notifications` column, non‑existent `customer_email` filter, invalid null `customer_id` inserts, broken ColourWell/uploads. | ✅ Fixed |
| F5 | **Medium** | Client entry chunk still **504.72 kB** (just over the 500 kB warning); `lucide-react` alone produces a 214 kB chunk. | ⚠️ Open — vendor `manualChunks` / per‑icon imports |
| F6 | **Medium** | Legacy `any` usage (~139 occurrences) and ~67 `console.*` calls; lint warnings for `exhaustive-deps`, Fast‑Refresh, unused imports. | ⚠️ Open — incremental cleanup |
| F7 | **Medium** | No automated DB type generation; `Database` is hand‑maintained and already drifted. | ⚠️ Open — `supabase gen types` |
| F8 | **Low** | Docs stale: `README.md` and `PROJECT_ARCHITECTURE_AND_ROADMAP.md` describe the old layout (`rwash-admin`, `rwash-client`, `run-servers.js`, an Android app that no longer exists) and contain mojibake (`â€“`, `�?"`). | ⚠️ Open |
| F9 | **Low** | No coverage thresholds; test suite is small (20 tests total). | ⚠️ Open |
| F10 | **Low** | CSP/security headers exist in `netlify.toml` but must be re‑verified after this deploy. | ⚠️ Verify on deploy |

---

## 6. Remaining roadmap (prioritised)

### P0 — before next production deploy
1. **Reconcile the schema (F1).**
   - Pick one source of truth (`001_master_production_schema_v2.sql`).
   - Add a forward migration that `ALTER`s `notification_campaign_logs` to the tracking shape (`event`, `platform`, `user_id`, `token_hint`, `detail`, `created_at`) and backfills from the old columns.
   - Drop/rename the competing `master_supabase_production_schema.sql` to `docs/legacy/` so it cannot be run accidentally.
2. **Patch CVEs (F2).** Upgrade `react-router-dom` and `firebase` within their current majors first; validate with typecheck/build/tests; only then consider major bumps. Track `websocket-driver` via Firebase.
3. **Smoke‑test the flows touched here** against a staging Supabase: booking status update → customer notification, coupon creation, colour theme save, avatar upload, login profile fetch.

### P1 — next sprint
4. **Generate DB types (F7):** `supabase gen types typescript --linked > apps/admin/src/types/database.ts`, then re‑export from `types/index.ts`.
5. **Reduce client entry chunk (F5):** add `manualChunks` (react, router, supabase) and import icons individually.
6. **Add a compliance/coverage gate (F9):** set a modest coverage floor in Vitest and extend tests around booking status transitions and auth guards.

### P2 — continuous improvement
7. Replace remaining `any` at service boundaries; remove dead `console.*` (route through a small logger).
8. Rewrite `README.md` and `PROJECT_ARCHITECTURE_AND_ROADMAP.md` for the current `apps/*` + `supabase/functions` layout; fix mojibake.
9. Add a `npm audit` job (non‑blocking) to CI and a monthly dependency review.

---

## 7. How to reproduce the verification

```bash
# from repo root
npm install
npm run typecheck     # both apps, 0 errors
npm run lint          # warnings only
npm test              # admin 16 + client 4
npm run build         # both apps
```

CI runs the same sequence in `.github/workflows/ci.yml` on Node 22.

---

## 8. Changed files

**Toolchain / config**
- `package.json`, `package-lock.json`, `apps/admin/package.json`, `apps/client/package.json`
- `apps/admin/tsconfig.json`
- `.github/workflows/ci.yml` (new)

**Admin**
- `src/App.tsx`, `src/main.tsx`
- `src/types/index.ts`
- `src/pages/Bookings.tsx`, `Customers.tsx`, `Dashboard.tsx`, `Offers.tsx`, `Settings.tsx`, `Subscriptions.tsx`
- `src/services/bookingService.ts`, `src/utils/invoiceGenerator.ts`
- `src/components/ErrorBoundary.tsx` (new)

**Client**
- `src/App.tsx`, `src/main.tsx`
- `src/components/ClientHeader.tsx`, `Navbar.tsx`, `ErrorBoundary.tsx` (new)
- `src/pages/ClientDashboard.tsx`, `ClientLogin.tsx`, `ClientProfile.tsx`, `Profile.tsx`
- `src/utils/invoiceGenerator.ts`, `themeHelper.ts`

---

## 9. Bottom line

- **Before:** type‑checking was broken; several production flows wrote to non‑existent columns or used invalid component props; admin shipped a single 1.8 MB bundle.
- **After:** both apps typecheck clean, build clean, and pass all tests; the admin bundle is ~5× smaller and the customer bundle ~1.7× smaller; crashes are contained by an error boundary; CI enforces the whole sequence.
- **Biggest remaining risk** is **schema drift** (F1), not application code. Fixing that and patching the Firebase/router CVEs is the next production‑blocking work.
