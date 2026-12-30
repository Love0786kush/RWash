// Single source of truth for the CORS origin allow-list (audit fix 2026-12-06).
//
// Every edge function imports `isAllowedOrigin` from here instead of keeping
// its own copy of the list — one place to edit, one place to audit.
//
// Defaults cover local dev + the production domains. Add or override origins
// at runtime with the `ALLOWED_ORIGINS` project secret (comma separated), e.g.
//   ALLOWED_ORIGINS=https://rwash.pages.dev,https://www.rwash.pages.dev
export const DEFAULT_ORIGINS: string[] = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
  'https://rwash.pages.dev',
  'https://rwash-admin.pages.dev',
  'https://www.rwash.pages.dev',
  'https://rwash.com',
  'https://www.rwash.com',
  'https://rwash.in',
  'https://www.rwash.in',
]

/** Defaults + anything configured in the ALLOWED_ORIGINS secret, de-duplicated. */
export function allowedOrigins(): string[] {
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return [...new Set([...DEFAULT_ORIGINS, ...extra])]
}

/**
 * `null` (no Origin header) is allowed: native clients and server-to-server
 * calls omit it; those paths do their own authentication.
 */
export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true
  return allowedOrigins().includes(origin)
}
