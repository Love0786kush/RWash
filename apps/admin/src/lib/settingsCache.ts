import { supabase } from './supabase'

export type SettingsRow = {
  id: number
  business_name?: string
  logo_url?: string | null
  social_links?: Record<string, any> | null
  [key: string]: any
}

let cache: SettingsRow | null = null
let inflight: Promise<SettingsRow | null> | null = null

/**
 * Public branding read. The `settings` row is admin-only (RLS), so before the
 * admin signs in the brand name / logo / theme come from the `public_settings`
 * view, which anon can read. Never cached: it is only a partial row and must
 * not shadow the full settings row once an admin session exists.
 */
async function readPublicSettings(): Promise<SettingsRow | null> {
  const { data, error } = await supabase
    .from('public_settings')
    .select('id, business_name, logo_url, social_links')
    .eq('id', 1)
    .maybeSingle()
  if (error || !data) return null
  return data as SettingsRow
}

/** Single shared read for the settings row. Repeat callers reuse the cached result. */
export async function getSettings(force = false): Promise<SettingsRow | null> {
  if (cache && !force) return cache
  if (inflight && !force) return inflight
  inflight = (async () => {
    const { data, error } = await supabase
      .from('settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()
    if (!error && data) {
      cache = data as SettingsRow
      return cache
    }
    return await readPublicSettings()
  })()
  try {
    return await inflight
  } finally {
    inflight = null
  }
}

/** Merge keys into social_links with one read + one write, then notify listeners. */
export async function patchSocialLinks(patch: Record<string, any>): Promise<SettingsRow | null> {
  const current = await getSettings()
  const social_links = { ...(current?.social_links || {}), ...patch }
  const { error } = await supabase
    .from('settings')
    .update({ social_links, updated_at: new Date().toISOString() })
    .eq('id', 1)
  if (error) throw error
  cache = { ...(current || { id: 1 }), social_links }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('rwash:settings-updated', { detail: cache }))
  }
  return cache
}

export function setSettingsCache(row: SettingsRow) {
  cache = row
}

export function clearSettingsCache() {
  cache = null
}
