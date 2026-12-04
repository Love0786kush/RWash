// Legacy wrapper — OTP is now handled entirely by the secure otp-auth edge function.
import { sendOtpSms, verifyOtpSms } from './omniOtp'

export async function omniSendOtp(
  phone: string,
  _appName = 'RWash'
): Promise<{ success: boolean; message: string; session_id?: string }> {
  const result = await sendOtpSms(phone)
  return {
    success: result.success,
    message: result.message || (result.success ? 'OTP sent' : 'Failed to send OTP'),
    session_id: result.sessionId,
  }
}

export async function omniVerifyOtp(
  sessionId: string,
  otp: string
): Promise<{ verified: boolean; message: string }> {
  const result = await verifyOtpSms(sessionId, otp)
  return { verified: result.verified, message: result.message || '' }
}
