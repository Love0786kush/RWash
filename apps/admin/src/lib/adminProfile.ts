import { supabase } from './supabase'

export interface AdminProfile {
  display_name: string
  avatar_url: string | null
}

const CACHE_KEY = 'rwash_admin_profile'
const EVENT = 'rwash:admin-profile'

const fallback: AdminProfile = { display_name: 'Admin', avatar_url: null }

export function getAdminProfile(): AdminProfile {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

export function setAdminProfile(profile: AdminProfile) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(profile))
  window.dispatchEvent(new CustomEvent(EVENT, { detail: profile }))
}

export function subscribeAdminProfile(cb: (profile: AdminProfile) => void) {
  const handler = (e: Event) => cb((e as CustomEvent<AdminProfile>).detail)
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}

export async function loadAdminProfile(): Promise<AdminProfile> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return getAdminProfile()
  const { data } = await supabase
    .from('admin_ui_settings')
    .select('display_name, avatar_url')
    .eq('admin_id', user.id)
    .maybeSingle()
  const profile: AdminProfile = {
    display_name: data?.display_name || user.user_metadata?.full_name || 'Admin',
    avatar_url: data?.avatar_url || user.user_metadata?.avatar_url || null,
  }
  setAdminProfile(profile)
  return profile
}

export async function saveAdminProfile(profile: AdminProfile) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not signed in')
  const { error } = await supabase.from('admin_ui_settings').upsert({
    admin_id: user.id,
    display_name: profile.display_name.trim() || 'Admin',
    avatar_url: profile.avatar_url || null,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  setAdminProfile(profile)
}
