// Shared registration dedupe check for website + Android app.
// The app can call the same edge function with its publishable key.
import { supabase } from '../lib/supabase'

export interface RegistrationCheck {
  exists: boolean
  byEmail: boolean
  byPhone: boolean
}

export async function checkRegistration(email?: string, phone?: string): Promise<RegistrationCheck> {
  const { data, error } = await supabase.functions.invoke('check-registration', {
    body: {
      email: email?.trim() || null,
      phone: phone?.replace(/\D/g, '') || null,
    },
  })
  if (error) throw error
  return (data ?? { exists: false, byEmail: false, byPhone: false }) as RegistrationCheck
}

export function registrationConflictMessage(result: RegistrationCheck): string | null {
  if (!result.exists) return null
  if (result.byEmail && result.byPhone) return 'This email and phone number are already registered. Please sign in instead.'
  if (result.byEmail) return 'This email is already registered. Please sign in instead.'
  return 'This phone number is already registered. Please sign in instead.'
}
