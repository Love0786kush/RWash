// apps/client/src/context/AuthContext.tsx
// Complete Supabase Authentication: Email, Google OAuth, Phone OTP & Database Profile Sync
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { authService } from '../services/authService'
import type { User } from '@supabase/supabase-js'
import type { Customer, Profile } from '../types'

export interface CompleteProfileData {
  name: string
  phone: string
  email?: string
  address?: string
  city?: string
  avatarUrl?: string
  vehicle?: {
    brand: string
    model: string
    vehicleNumber: string
    color: string
    vehicleType: 'Sedan' | 'SUV' | 'Hatchback' | 'Luxury' | 'Bike' | 'Commercial'
  }
}

// ── Local session helpers ───────────────────────────────────────────────────
// Supabase persists the session under `sb-<project-ref>-auth-token`. Reading
// it directly lets us skip the network round-trip (and the failed refresh it
// can trigger) when nobody is signed in.

const SESSION_KEY_PREFIX = 'sb-'
const SESSION_KEY_SUFFIX = 'auth-token'

function getSessionStorageKey(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith(SESSION_KEY_PREFIX) && key.includes(SESSION_KEY_SUFFIX)) {
        return key
      }
    }
  } catch {
    // Private mode / storage disabled — treat as "no session".
  }
  return null
}

function hasStoredSession(): boolean {
  return getSessionStorageKey() !== null
}

/** Drops the persisted session locally — no network call, no console noise. */
function clearStoredSession(): void {
  const key = getSessionStorageKey()
  if (!key) return
  try {
    localStorage.removeItem(key)
  } catch {
    // Ignore — nothing else to do.
  }
}

interface AuthContextValue {
  user: User | null
  customer: Customer | null
  profile: Profile | null
  loading: boolean
  isProfileComplete: boolean
  sendOtp: (phone: string) => Promise<{ error: string | null }>
  verifyOtp: (phone: string, token: string) => Promise<{ error: string | null; isNewUser?: boolean; existingName?: string; existingEmail?: string; avatarUrl?: string }>
  sendEmailOtp: (email: string) => Promise<{ error: string | null }>
  verifyEmailOtp: (email: string, token: string) => Promise<{ error: string | null; session?: any }>
  setPasswordAndProfile: (password: string, fullName: string, phone?: string) => Promise<{ error: string | null }>
  signInWithEmail: (email: string, pass: string) => Promise<{ error: string | null }>
  signUpWithEmail: (email: string, pass: string, name: string, phone?: string) => Promise<{ error: string | null }>
  signInWithGoogle: () => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
  saveCompleteProfile: (data: CompleteProfileData) => Promise<{ error: string | null }>
  resetPasswordForEmail: (email: string) => Promise<{ error: string | null }>
  updateUserPassword: (password: string) => Promise<{ error: string | null }>
  profileError: string | null
  // Aliases for backwards compatibility
  sendMobileOtp: (phone: string) => Promise<{ error: string | null }>
  verifyMobileOtp: (phone: string, token: string) => Promise<{ error: string | null; isNewUser?: boolean; existingName?: string; existingEmail?: string; avatarUrl?: string }>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)
  // Monotonic sequence so only the latest fetch may write state (prevents
  // out-of-order responses and duplicate concurrent provisioning).
  const fetchSeqRef = React.useRef(0)

  const checkProfileCompleteness = (p: Profile | null, c: Customer | null): boolean => {
    const name = (p?.full_name || c?.name || '').trim()
    const phone = (p?.phone_number || c?.phone || '').trim()

    // Valid name cannot be empty or default placeholder
    const hasValidName = name.length >= 2 && name.toLowerCase() !== 'customer'
    // Valid phone must have at least 10 digits
    const hasValidPhone = phone.replace(/\D/g, '').length >= 10

    return hasValidName && hasValidPhone
  }

  const isProfileComplete = checkProfileCompleteness(profile, customer)

  const fetchCustomerProfile = useCallback(async (userId: string, currentUser?: User) => {
    const seq = ++fetchSeqRef.current
    const isCurrent = () => fetchSeqRef.current === seq

    // The app and the website write the same person into two tables, and they
    // do not always fill the same columns (e.g. avatar/address may live only
    // in `profiles`). Merge fill-only fallbacks both ways so every surface —
    // dashboard, sidebar, header, profile form — sees the complete record.
    const applyMerged = (prof: any, cust: any) => {
      if (prof) {
        setProfile({
          ...prof,
          full_name: prof.full_name?.trim() ? prof.full_name : cust?.name,
          email: prof.email || cust?.email || null,
          phone_number: prof.phone_number || cust?.phone || null,
          avatar_url: prof.avatar_url || cust?.avatar_url || null,
          address: prof.address || cust?.address || null,
          city: prof.city || cust?.city || null,
        } as Profile)
      }
      if (cust) {
        setCustomer({
          ...cust,
          name:
            cust.name?.trim() && cust.name !== 'Customer'
              ? cust.name
              : prof?.full_name || cust.name,
          email: cust.email || prof?.email || null,
          phone: cust.phone || prof?.phone_number || null,
          avatar_url: cust.avatar_url || prof?.avatar_url || null,
          address: cust.address || prof?.address || null,
          city: cust.city || prof?.city || null,
        } as unknown as Customer)
      }
    }

    try {
      // 1+2. Profiles and customers in parallel — the dashboard waits on this.
      const [profRes, custRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('customers')
          .select('*')
          .or(`user_id.eq.${userId},profile_id.eq.${userId}`)
          .maybeSingle(),
      ])
      const profData = profRes.data
      const custData = custRes.data

      if (!isCurrent()) return
      applyMerged(profData, custData)

      // 3. Defensive auto-provisioning if missing in Supabase
      if (!custData || !profData) {
        const u = currentUser || (await supabase.auth.getUser()).data.user
        if (u) {
          await authService.syncUserProfile(u)

          // Re-fetch once after sync
          const [reProf, reCust] = await Promise.all([
            supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
            supabase.from('customers').select('*').or(`user_id.eq.${userId},profile_id.eq.${userId}`).maybeSingle(),
          ])

          if (!isCurrent()) return
          applyMerged(reProf.data, reCust.data)
        }
      }

      if (isCurrent()) setProfileError(null)
    } catch (e) {
      console.warn('Customer profile load error:', e)
      if (isCurrent()) setProfileError('Could not load your profile. Please check your connection and retry.')
    } finally {
      if (isCurrent()) setLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true

    // ── Session bootstrap ────────────────────────────────────────────────
    // `getSession()` always hits the auth server when a stored session has
    // expired, which produces a failed refresh (HTTP 400) in the browser
    // console for every visitor. Only ask for a session when one is actually
    // stored, and treat a rejected refresh as "signed out" instead of an
    // error the user can see.
    if (hasStoredSession()) {
      supabase.auth
        .getSession()
        .then(({ data, error }) => {
          if (!mounted) return
          if (error) {
            clearStoredSession()
            setUser(null)
            setLoading(false)
            return
          }
          const u = data.session?.user ?? null
          setUser(u)
          if (u) {
            fetchCustomerProfile(u.id, u)
          } else {
            setLoading(false)
          }
        })
        .catch(() => {
          if (!mounted) return
          clearStoredSession()
          setUser(null)
          setLoading(false)
        })
    } else {
      setUser(null)
      setLoading(false)
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return
      const u = session?.user ?? null
      setUser(u)

      if (u) {
        // Profile provisioning/refetch is handled inside fetchCustomerProfile
        // (idempotent, fill-only) — no separate sync write here to avoid
        // duplicate concurrent writes on session restore.
        await fetchCustomerProfile(u.id, u)
      } else {
        setProfile(null)
        setCustomer(null)
        setLoading(false)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [fetchCustomerProfile])

  async function sendOtp(phone: string) {
    return authService.sendPhoneOtp(phone)
  }

  async function verifyOtp(phone: string, token: string) {
    const res = await authService.verifyPhoneOtp(phone, token)
    if (res.error) {
      return { error: res.error }
    }

    const { data: { user: currentUser } } = await supabase.auth.getUser()
    if (currentUser) {
      await fetchCustomerProfile(currentUser.id, currentUser)
      const { data: existingCust } = await supabase
        .from('customers')
        .select('*')
        .or(`user_id.eq.${currentUser.id},profile_id.eq.${currentUser.id}`)
        .maybeSingle()

      if (existingCust && existingCust.name && existingCust.name !== 'Customer') {
        return {
          error: null,
          isNewUser: false,
          existingName: existingCust.name,
          existingEmail: existingCust.email ?? undefined,
          avatarUrl: existingCust.avatar_url ?? undefined,
        }
      }
    }

    return { error: null, isNewUser: true }
  }

  async function sendEmailOtp(email: string) {
    return authService.sendEmailOtp(email)
  }

  async function verifyEmailOtp(email: string, token: string) {
    return authService.verifyEmailOtp(email, token)
  }

  async function setPasswordAndProfile(password: string, fullName: string, phone?: string) {
    const res = await authService.setPasswordAndProfile(password, fullName, phone)
    if (!res.error) {
      const { data: { user: u } } = await supabase.auth.getUser()
      if (u) await fetchCustomerProfile(u.id, u)
    }
    return res
  }

  async function saveCompleteProfile(data: CompleteProfileData): Promise<{ error: string | null }> {
    try {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      if (!currentUser) return { error: 'User is not authenticated' }

      const cleanPhone = data.phone.replace(/\D/g, '')
      const formattedPhone = cleanPhone.startsWith('91') && cleanPhone.length === 12
        ? `+${cleanPhone}`
        : `+91${cleanPhone.slice(-10)}`

      // 1. Update profiles table
      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert({
          id: currentUser.id,
          full_name: data.name.trim(),
          email: data.email?.trim() || currentUser.email || null,
          phone_number: formattedPhone,
          address: data.address?.trim() || null,
          city: data.city?.trim() || null,
          avatar_url: data.avatarUrl || null,
        }, { onConflict: 'id' })

      if (profileErr) throw profileErr

      // 2. Update customers table
      const { data: updatedCust, error: custErr } = await supabase
        .from('customers')
        .upsert({
          user_id: currentUser.id,
          profile_id: currentUser.id,
          name: data.name.trim(),
          email: data.email?.trim() || currentUser.email || null,
          phone: formattedPhone,
          address: data.address?.trim() || null,
          city: data.city?.trim() || null,
          avatar_url: data.avatarUrl || null,
          status: 'Active',
        }, { onConflict: 'user_id' })
        .select()
        .single()

      if (custErr) throw custErr

      // 3. Register vehicle if provided
      if (data.vehicle && data.vehicle.brand && data.vehicle.model && data.vehicle.vehicleNumber) {
        const custId = updatedCust?.id || customer?.id
        if (custId) {
          await supabase.from('vehicles').upsert({
            customer_id: custId,
            brand: data.vehicle.brand.trim(),
            model: data.vehicle.model.trim(),
            vehicle_number: data.vehicle.vehicleNumber.trim().toUpperCase(),
            color: data.vehicle.color.trim() || 'White',
            vehicle_type: data.vehicle.vehicleType || 'Sedan',
            is_default: true,
          }, { onConflict: 'customer_id,vehicle_number' })
        }
      }

      await fetchCustomerProfile(currentUser.id, currentUser)
      return { error: null }
    } catch (err: any) {
      console.error('saveCompleteProfile error:', err)
      return { error: err?.message || 'Failed to save profile. Please try again.' }
    }
  }

  async function signInWithEmail(email: string, pass: string) {
    const res = await authService.signInWithEmail(email, pass)
    if (!res.error && res.session?.user) {
      await fetchCustomerProfile(res.session.user.id, res.session.user)
    }
    return res
  }

  async function signUpWithEmail(email: string, pass: string, name: string, phone?: string) {
    return authService.signUpWithEmail(email, pass, name, phone)
  }

  async function signInWithGoogle() {
    return authService.signInWithGoogle()
  }

  async function signOut() {
    fetchSeqRef.current++ // invalidate any in-flight profile fetch
    await authService.signOut()
    setUser(null)
    setCustomer(null)
    setProfile(null)
    setProfileError(null)
  }

  async function refreshProfile() {
    if (user) await fetchCustomerProfile(user.id, user)
  }

  async function resetPasswordForEmail(email: string) {
    return authService.resetPasswordForEmail(email)
  }

  async function updateUserPassword(password: string) {
    return authService.updateUserPassword(password)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        customer,
        profile,
        loading,
        isProfileComplete,
        sendOtp,
        verifyOtp,
        sendEmailOtp,
        verifyEmailOtp,
        setPasswordAndProfile,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        signOut,
        refreshProfile,
        saveCompleteProfile,
        resetPasswordForEmail,
        updateUserPassword,
        profileError,
        // Aliases
        sendMobileOtp: sendOtp,
        verifyMobileOtp: verifyOtp,
        logout: signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export const useClientAuth = useAuth
