// Legacy SMS gateway wrapper. All provider credentials now stay server-side.
import { sendOtpSms as sendViaProxy, verifyOtpSms as verifyViaProxy } from './omniOtp'

export interface SmsGatewayConfig {
  enabled: boolean
  provider: 'httpsms' | 'custom_http' | 'omniotp'
  api_key_configured: boolean
  from_number?: string
  message_template?: string
}

export interface SendOtpResult {
  success: boolean
  message: string
  sessionId?: string
  sentViaSms?: boolean
}

export async function getHttpsmsConfig(): Promise<SmsGatewayConfig> {
  return { enabled: true, provider: 'omniotp', api_key_configured: true }
}

export function isHttpsmsConfigured(): boolean {
  return true
}

export function normalizePhone(raw: string): string {
  let p = (raw || '').replace(/[\s-]/g, '')
  if (/^\d{10}$/.test(p)) p = '+91' + p
  return p
}

export function isValidPhone(raw: string): boolean {
  return /^\+\d{10,15}$/.test(normalizePhone(raw))
}

export function generateOtp(length = 6): string {
  const values = new Uint32Array(length)
  crypto.getRandomValues(values)
  let otp = ''
  for (let i = 0; i < length; i++) otp += values[i] % 10
  if (otp.startsWith('0')) otp = '1' + otp.slice(1)
  return otp
}

export async function sendOtpSms(to: string, _otp?: string): Promise<SendOtpResult> {
  const result = await sendViaProxy(to)
  return {
    success: result.success,
    message: result.message || (result.success ? 'OTP sent' : 'Failed to send OTP'),
    sessionId: result.sessionId,
    sentViaSms: result.sentViaSms,
  }
}

export async function verifyOtpSms(sessionId: string, otp: string) {
  return verifyViaProxy(sessionId, otp)
}
