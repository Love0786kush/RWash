// apps/client/src/services/authService.ts
// Comprehensive Supabase Authentication Service (Google OAuth, Phone OTP, Email)
import { supabase } from '../lib/supabase'
import type { User } from '@supabase/supabase-js'
import { checkRegistration, registrationConflictMessage } from './registrationService'

/**
 * Supabase's SMS hook failures surface as `AuthRetryableFetchError` whose
 * `message` is often just `"{}"`. Pull every field we can out of the error
 * and turn it into something a person can act on.
 */
const describeOtpError = (error: any): string => {
  const raw: string[] = []
  const push = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) raw.push(value.trim())
  }

  push(error?.message)
  push(error?.msg)
  push(error?.error_description)
  push(error?.error)
  if (error?.context && typeof error.context === 'object') {
    push((error.context as any).msg)
    push((error.context as any).error_description)
  }
  if (error?.body && typeof error.body === 'object') {
    push((error.body as any).msg)
    push((error.body as any).message)
    push((error.body as any).error_description)
  }

  const detail = raw.join(' ').trim()
  const lower = detail.toLowerCase()
  const status = typeof error?.status === 'number' ? error.status : undefined

  if (lower.includes('sms provider') || lower.includes('did not accept')) {
    return 'We could not send the SMS right now. Please try again in a minute.'
  }
  if (lower.includes('rate limit') || lower.includes('too many') || status === 429) {
    return 'Too many OTP requests. Please wait a minute and try again.'
  }
  if (lower.includes('phone') && lower.includes('invalid')) {
    return 'That phone number does not look valid. Please check it and try again.'
  }
  if (lower.includes('signups not allowed') || lower.includes('signup')) {
    return 'Phone sign-in is currently disabled. Please use email to continue.'
  }
  // A 5xx from Auth means the SMS hook failed (the provider rejected the
  // message). supabase-js drops the response body on 5xx, so the real reason
  // never reaches us — say what actually happened instead of blaming the
  // phone number.
  if (status && status >= 500) {
    return 'We could not send the SMS right now. Please try again in a minute.'
  }
  if (detail && detail !== '{}' && detail.length < 160) return detail

  return 'We could not send the OTP. Please check your phone number and try again.'
}

export const authService = {
  // 1. Phone OTP (WhatsApp / SMS Login & Signup)
  async sendPhoneOtp(phone: string): Promise<{ error: string | null }> {
    try {
      const clean = phone.replace(/\D/g, '')
      const formatted = clean.startsWith('91') && clean.length === 12
        ? `+${clean}`
        : `+91${clean.slice(-10)}`

      // No dedupe check here: this is the sign-in path, so an already
      // registered phone is exactly what we expect. Auth creates the user on
      // the first OTP and verifies the code on every later one.
      const { error } = await supabase.auth.signInWithOtp({
        phone: formatted,
      })
      if (error) return { error: describeOtpError(error) }
      return { error: null }
    } catch (err: any) {
      return { error: describeOtpError(err) }
    }
  },

  async verifyPhoneOtp(phone: string, token: string): Promise<{ error: string | null; session?: any }> {
    try {
      const clean = phone.replace(/\D/g, '')
      const formatted = clean.startsWith('91') && clean.length === 12
        ? `+${clean}`
        : `+91${clean.slice(-10)}`

      const { data, error } = await supabase.auth.verifyOtp({
        phone: formatted,
        token: token.trim(),
        type: 'sms',
      })
      if (error) return { error: error.message }

      if (data?.user) {
        await this.syncUserProfile(data.user)
      }

      return { error: null, session: data?.session }
    } catch (err: any) {
      return { error: err?.message || 'Failed to verify SMS code.' }
    }
  },

  // 2. Email & Password Sign In
  async signInWithEmail(email: string, password: string): Promise<{ error: string | null; session?: any }> {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) return { error: error.message }

      if (data?.user) {
        await this.syncUserProfile(data.user)
      }

      return { error: null, session: data?.session }
    } catch (err: any) {
      return { error: err?.message || 'Login failed. Please check credentials.' }
    }
  },

  // 3. Email OTP Flow (Create Account / Passwordless)
  async sendEmailOtp(email: string): Promise<{ error: string | null }> {
    try {
      const check = await checkRegistration(email)
      const conflict = registrationConflictMessage(check)
      if (conflict) return { error: conflict }
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/login`,
        },
      })
      if (error) return { error: error.message }
      return { error: null }
    } catch (err: any) {
      return { error: err?.message || 'Failed to send email verification code.' }
    }
  },

  async verifyEmailOtp(email: string, token: string): Promise<{ error: string | null; session?: any }> {
    try {
      let res = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: token.trim(),
        type: 'email',
      })
      if (res.error) {
        res = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: token.trim(),
          type: 'signup',
        })
      }
      if (res.error) return { error: res.error.message }

      if (res.data?.user) {
        await this.syncUserProfile(res.data.user)
      }

      return { error: null, session: res.data?.session }
    } catch (err: any) {
      return { error: err?.message || 'Invalid or expired email OTP.' }
    }
  },

  async setPasswordAndProfile(password: string, fullName: string, phone?: string): Promise<{ error: string | null }> {
    try {
      const { data: { user }, error: updateErr } = await supabase.auth.updateUser({
        password,
        data: {
          full_name: fullName.trim(),
          phone: phone?.trim() || '',
        },
      })
      if (updateErr) return { error: updateErr.message }

      if (user) {
        await this.syncUserProfile(user, {
          fullName: fullName.trim(),
          phone: phone?.trim(),
        })
      }
      return { error: null }
    } catch (err: any) {
      return { error: err?.message || 'Failed to update password and profile.' }
    }
  },

  async signUpWithEmail(email: string, password: string, fullName: string, phone?: string): Promise<{ error: string | null }> {
    try {
      const check = await checkRegistration(email, phone)
      const conflict = registrationConflictMessage(check)
      if (conflict) return { error: conflict }
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone?.trim() || '',
          },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      })
      if (error) return { error: error.message }

      if (data?.user) {
        await this.syncUserProfile(data.user, {
          fullName: fullName.trim(),
          phone: phone?.trim(),
        })
      }

      return { error: null }
    } catch (err: any) {
      return { error: err?.message || 'Account creation failed.' }
    }
  },

  // 4. Google OAuth Sign In
  async signInWithGoogle(): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/login`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      })
      if (error) return { error: error.message }
      return { error: null }
    } catch (err: any) {
      return { error: err?.message || 'Google authentication failed.' }
    }
  },

  // 5. Defensively sync profile & customer to Supabase tables.
  //    FILL-ONLY: existing non-empty user-edited values are NEVER overwritten;
  //    this runs on every session restore, so writes must be idempotent.
  async syncUserProfile(user: User, overrides?: { fullName?: string; phone?: string; avatarUrl?: string }) {
    if (!user) return

    const rawMeta = user.user_metadata || {}
    const metaName = (
      overrides?.fullName ||
      rawMeta.full_name ||
      rawMeta.name ||
      rawMeta.user_name ||
      (user.email ? user.email.split('@')[0] : '') ||
      ''
    ).trim()

    const metaAvatar = overrides?.avatarUrl || rawMeta.avatar_url || rawMeta.picture || null
    const metaPhone = (overrides?.phone || user.phone || rawMeta.phone || rawMeta.phone_number || '').trim() || null
    const email = (user.email || rawMeta.email || '').trim() || null

    try {
      // 1. profiles — only fill blanks on an existing row
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('full_name, email, phone_number, avatar_url')
        .eq('id', user.id)
        .maybeSingle()

      if (existingProfile) {
        const patch: Record<string, unknown> = {}
        if (!existingProfile.full_name && metaName) patch.full_name = metaName
        if (!existingProfile.email && email) patch.email = email
        if (!existingProfile.phone_number && metaPhone) patch.phone_number = metaPhone
        if (!existingProfile.avatar_url && metaAvatar) patch.avatar_url = metaAvatar
        if (Object.keys(patch).length > 0) {
          await supabase.from('profiles').update(patch).eq('id', user.id)
        }
      } else {
        await supabase.from('profiles').upsert({
          id: user.id,
          full_name: metaName || 'Customer',
          email: email,
          phone_number: metaPhone,
          avatar_url: metaAvatar,
        }, { onConflict: 'id' })
      }

      // 2. customers — same fill-only logic
      const { data: existingCustomer } = await supabase
        .from('customers')
        .select('name, email, phone, avatar_url')
        .or(`user_id.eq.${user.id},profile_id.eq.${user.id}`)
        .maybeSingle()

      if (existingCustomer) {
        const patch: Record<string, unknown> = {}
        if (!existingCustomer.name && metaName) patch.name = metaName
        if (!existingCustomer.email && email) patch.email = email
        if (!existingCustomer.phone && metaPhone) patch.phone = metaPhone
        if (!existingCustomer.avatar_url && metaAvatar) patch.avatar_url = metaAvatar
        if (Object.keys(patch).length > 0) {
          await supabase
            .from('customers')
            .update(patch)
            .or(`user_id.eq.${user.id},profile_id.eq.${user.id}`)
        }
      } else {
        await supabase.from('customers').upsert({
          user_id: user.id,
          profile_id: user.id,
          name: metaName || 'Customer',
          email: email,
          phone: metaPhone,
          avatar_url: metaAvatar,
          status: 'Active',
          first_login_source: 'website',
        }, { onConflict: 'user_id' })
      }
    } catch (err) {
      console.warn('Silent sync error (handled):', err)
    }
  },

  // 6. Forgot & Reset Password
  async resetPasswordForEmail(email: string): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) return { error: error.message }
      return { error: null }
    } catch (err: any) {
      return { error: err?.message || 'Failed to send password reset email.' }
    }
  },

  async updateUserPassword(password: string): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) return { error: error.message }
      return { error: null }
    } catch (err: any) {
      return { error: err?.message || 'Failed to update password.' }
    }
  },

  // 7. Sign Out
  async signOut(): Promise<void> {
    await supabase.auth.signOut()
  },
}
