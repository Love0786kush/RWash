# Domain cutover — rwash.com / rwash.in → Cloudflare Pages

Status checked 2026-12-06/07 (read-only DNS):

| Host | Current answer | Meaning |
|---|---|---|
| `rwash.pages.dev` | 172.66.47.177 / 172.66.44.79 | Live Pages app (works) |
| `rwash.com` | 86.105.245.69 | Legacy PHP host — **not** the Pages app |
| `www.rwash.com` | 86.105.245.69 | Same legacy host |
| `rwash.in` | no records | Burned/unconfigured |
| `www.rwash.in` | no records | Unconfigured |

Edge functions already allow `https://rwash.com`, `https://www.rwash.com`,
`https://rwash.in`, `https://www.rwash.in` and both pages.dev origins
(`supabase/functions/_shared/origins.ts`), so no function change is needed
after cutover.

## Steps (Cloudflare dashboard)

1. **Zone** — Cloudflare → Add a site → `rwash.com` (Free plan is fine).
   At the registrar, replace the nameservers with the pair Cloudflare assigns
   (`xxx.ns.cloudflare.com` / `yyy.ns.cloudflare.com`). Wait for "Active".
2. **Keep the legacy site reachable while testing** — in DNS, edit the existing
   `rwash.com` and `www.rwash.com` **A 86.105.245.69** records to
   `A old 86.105.245.69` (proxied off). Do not delete them; the origin host
   may reject requests without the bare hostname.
3. **Attach the custom domain** — Workers & Pages → project (client app) →
   Custom domains → Set up a domain → `rwash.com`; repeat for
   `www.rwash.com`. With the zone on the same account, Cloudflare creates the
   `CNAME → <project>.pages.dev` records itself. Remove any manually created
   conflicting A/CNAME record for the bare host first.
4. **TLS** — SSL/TLS → Overview → **Full (strict)**; Edge Certificates →
   Always Use HTTPS **on**; Minimum TLS 1.2 (or 1.3). Pages certificates are
   issued automatically for the attached hostnames.
5. **Cache** — Caching → Configuration → Caching Level **Standard**.
   `_headers` in the deployment already sets immutable caching for `/assets/*`
   and `no-store` where needed; do not add a page rule that caches HTML.
6. **Redirect policy** — decide the canonical host and keep the other as a
   301 (e.g. `www` → apex) via Bulk Redirects or a Redirect Rule. Both work;
   edge functions accept both.
7. **Repeat for `rwash.in`** if it is wanted: add the zone, attach
   `rwash.in` + `www.rwash.in` to the same Pages project, or add a 301 rule
   `rwash.in/* → https://rwash.com/:splat` and skip attaching it.
8. **Verify after cutover** (all should hold):
   - `curl -I https://rwash.com/` → 200, `content-security-policy` present.
   - `curl -sS -D - -o /dev/null -X POST -H "Origin: https://rwash.com"
      -H "Content-Type: application/json" -d '{"phone":"+919000000000"}'
      https://ehwmwqqetgcbswzyhwod.supabase.co/functions/v1/check-registration`
      → 200 + `access-control-allow-origin: https://rwash.com`.
   - Realtime still connects (browser devtools → WS to `wss://*.supabase.co`).
   - `https://rwash.com/admin` (if admin is a separate Pages project, attach
     its own domain, e.g. `admin.rwash.com`, to that project instead).

## Notes

- The Pages project serving the client is `rwash` (`rwash.pages.dev`); the
  admin app is a separate Pages project — attach e.g. `admin.rwash.com` to it.
- `ALLOWED_ORIGINS` Edge secret is optional belt-and-braces: defaults already
  include all four custom hosts. Add it only if you later add new domains:
  `https://rwash.com,https://www.rwash.com,https://rwash.in,https://www.rwash.in`.
- 86.105.245.69 is outside Cloudflare; once the domain is proxied, visitors no
  longer reach it. Take a backup of the legacy PHP site before step 3 if it
  still matters.
