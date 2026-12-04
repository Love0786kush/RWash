// Server-side OTP proxy. Provider keys never enter the browser bundle.
import { supabase } from '../lib/supabase'

export interface SendOtpResult {
  success: boolean
  sessionId?: string
  sentViaSms?: boolean
  message?: string
}

export interface VerifyOtpResult {
  success: boolean
  verified: boolean
  message?: string
}

export function normalizePhone(raw: string): string {
  let p = (raw || '').replace(/[\s-]/g, '')
  if (/^\d{10}$/.test(p)) p = '+91' + p
  return p
}

export function isValidPhone(raw: string): boolean {
  const p = normalizePhone(raw)
  return /^\+\d{10,15}$/.test(p)
}

function digits(raw: string): string {
  return normalizePhone(raw).replace(/\D/g, '').slice(-10)
}

export async function sendOtpSms(to: string, captchaToken?: string): Promise<SendOtpResult> {
  const phone = digits(to)
  if (phone.length !== 10) {
    throw new Error('Please enter a valid 10-digit mobile number.')
  }

  const { data, error } = await supabase.functions.invoke('otp-auth', {
    body: { action: 'send', phone, captcha_token: captchaToken },
  })

  if (error) return { success: false, message: 'OTP service unavailable.' }
  const result = (data || {}) as Record<string, unknown>
  if (result.success !== false) {
    return {
      success: true,
      sessionId: result.session_id ? String(result.session_id) : undefined,
      sentViaSms: true,
      message: typeof result.message === 'string' ? result.message : 'OTP sent successfully.',
    }
  }
  return { success: false, message: String(result.message || result.error || 'OTP could not be sent.') }
}

export async function verifyOtpSms(sessionId: string, otp: string): Promise<VerifyOtpResult> {
  const code = String(otp || '').replace(/\D/g, '')
  if (!sessionId || code.length !== 6) {
    return { success: false, verified: false, message: 'Invalid verification request.' }
  }

  const { data, error } = await supabase.functions.invoke('otp-auth', {
    body: { action: 'verify', session_id: sessionId, otp: code },
  })

  if (error) return { success: false, verified: false, message: 'Verification unavailable.' }
  const result = (data || {}) as Record<string, unknown>
  const verified = Boolean(result.verified || result.success)
  return {
    success: verified,
    verified,
    message: verified
      ? 'Phone number verified successfully.'
      : String(result.message || result.error || 'Invalid or expired OTP.'),
  }
}

export function isHttpsmsConfigured(): boolean {
  return true
}
