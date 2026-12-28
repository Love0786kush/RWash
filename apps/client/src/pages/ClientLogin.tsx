// apps/client/src/pages/ClientLogin.tsx
// Multi-Provider Authentication: Google, Phone OTP, Email+Password
// Signup: Name+Phone+Email → Email OTP verify → Set Password
import React, { useState, useEffect, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import {
  Car,
  ShieldCheck,
  AlertTriangle,
  Clock,
  User as UserIcon,
  Mail,
  Check,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Turnstile } from '../components/Turnstile'
import { Button, LoadingCircle } from '../components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'

// ─── 6-Digit OTP Box ──────────────────────────────────────────────────────────

interface OtpInputProps {
  value: string
  onChange: (otp: string) => void
  disabled?: boolean
  length?: number
  onComplete?: (otp: string) => void
}

export const OtpInput: React.FC<OtpInputProps> = ({ value, onChange, disabled, length = 6, onComplete }) => {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])
  // Spaces keep a cleared middle slot in place so later digits never shift left.
  const digits = Array.from({ length }, (_, i) => value[i] || ' ')

  useEffect(() => {
    const firstEmpty = digits.findIndex((d) => !d || d === ' ')
    const idx = firstEmpty === -1 ? length - 1 : firstEmpty
    inputRefs.current[idx]?.focus()
  }, [length])

  const handleDigitChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const char = e.target.value.replace(/\D/g, '').slice(-1)
    const next = [...digits]
    next[index] = char || ' '
    const combined = next.join('')
    onChange(combined)
    if (char && index < length - 1) inputRefs.current[index + 1]?.focus()
    if (!combined.includes(' ') && onComplete) onComplete(combined)
  }

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault()
      const next = [...digits]
      if (next[index] && next[index] !== ' ') {
        next[index] = ' '
        onChange(next.join(''))
      } else if (index > 0) {
        next[index - 1] = ' '
        onChange(next.join(''))
        inputRefs.current[index - 1]?.focus()
      }
    }
    if (e.key === 'ArrowLeft' && index > 0) inputRefs.current[index - 1]?.focus()
    if (e.key === 'ArrowRight' && index < length - 1) inputRefs.current[index + 1]?.focus()
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
    if (pasted) {
      const filled = (pasted + ' '.repeat(length)).slice(0, length)
      onChange(filled)
      inputRefs.current[Math.min(pasted.length, length - 1)]?.focus()
      if (!filled.includes(' ') && onComplete) onComplete(filled)
    }
  }

  return (
    <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 my-4">
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => { inputRefs.current[i] = el }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={1}
          disabled={disabled}
          value={digits[i] === ' ' ? '' : digits[i]}
          onChange={(e) => handleDigitChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          className={`h-12 w-9 rounded-xl border text-center text-lg font-bold outline-none transition-all duration-200 sm:h-13 sm:w-11 sm:text-xl ${
            digits[i] && digits[i] !== ' '
              ? 'border-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] text-[var(--theme-text,#0F172A)] ring-2 ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_20%,transparent)]'
              : 'border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] text-[var(--theme-text,#0F172A)] focus:border-[var(--theme-p,#1E293B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)]'
          } disabled:opacity-40`}
        />
      ))}
    </div>
  )
}

// ─── Flow Screens ─────────────────────────────────────────────────────────────

type Screen =
  | 'login'               // Default: Email + Password login
  | 'phone_input'         // Sign in with phone: mobile number
  | 'phone_otp'           // Sign in with phone: SMS OTP verification
  | 'signup_details'      // Create account: Name, Phone, Email
  | 'signup_email_otp'    // Create account: Email OTP verification
  | 'signup_password'     // Create account: Set Password

export const ClientLogin: React.FC = () => {
  const navigate = useNavigate()
  const {
    user,
    isProfileComplete,
    signInWithEmail,
    signInWithGoogle,
    sendMobileOtp,
    verifyMobileOtp,
    sendEmailOtp,
    verifyEmailOtp,
    setPasswordAndProfile,
    loading: authLoading,
  } = useClientAuth()
  const { showToast } = useToast()

  // Default to signup if route is /signup
  const [screen, setScreen] = useState<Screen>(() => {
    return window.location.pathname.includes('signup') ? 'signup_details' : 'login'
  })
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Multi-step signup: the email-OTP step creates a Supabase session BEFORE the
  // password step runs. While inside the signup steps we publish a flag so the
  // app-level auth guards (route guard + AppContent redirect) don't bounce the
  // user past the password screen.
  const signupScreens: Screen[] = ['signup_details', 'signup_email_otp', 'signup_password']
  useEffect(() => {
    if (signupScreens.includes(screen)) {
      sessionStorage.setItem('signup_flow_active', '1')
    } else {
      sessionStorage.removeItem('signup_flow_active')
    }
    return () => sessionStorage.removeItem('signup_flow_active')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen])

  // 1. Login State (Email + Password only)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)

  // 2. Phone Login State
  const [phoneNumber, setPhoneNumber] = useState('')
  const [phoneOtp, setPhoneOtp] = useState('')
  const [phoneResendIn, setPhoneResendIn] = useState(0)

  // 3. Create Account State (Name + Phone + Email OTP + Password)
  const [signupName, setSignupName] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupEmailOtp, setSignupEmailOtp] = useState('')
  const [emailResendIn, setEmailResendIn] = useState(0)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)

  // Branding
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [businessName, setBusinessName] = useState('RWash')
  const [captchaSiteKey, setCaptchaSiteKey] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)

  // Timers
  useEffect(() => {
    if (phoneResendIn <= 0) return
    const t = setTimeout(() => setPhoneResendIn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [phoneResendIn])

  useEffect(() => {
    if (emailResendIn <= 0) return
    const t = setTimeout(() => setEmailResendIn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [emailResendIn])

  // Redirect if logged in: check profile completeness against database.
  // Never redirect mid-signup (email-OTP session must reach the password step).
  useEffect(() => {
    if (!authLoading && user) {
      const midSignup = screen === 'signup_email_otp' || screen === 'signup_password'
      if (!midSignup) {
        if (!isProfileComplete) {
          navigate('/setup-profile', { replace: true })
        } else {
          navigate('/dashboard', { replace: true })
        }
      }
    }
  }, [user, isProfileComplete, authLoading, screen, navigate])

  // Load brand details
  useEffect(() => {
    void supabase
      .from('public_settings')
      .select('logo_url, business_name, social_links')
      .maybeSingle()
      .then(
        ({ data }) => {
          if (data?.logo_url) setLogoUrl(data.logo_url)
          if (data?.business_name) setBusinessName(data.business_name)
          setCaptchaSiteKey((data?.social_links as any)?.captcha?.site_key || '')
        },
        () => {},
      )
  }, [])

  // ─── 1. Email + Password Login (Direct — no secondary OTP) ────────────────
  const verifyCaptcha = async (): Promise<boolean> => {
    if (!captchaSiteKey) return true
    const { data, error } = await supabase.functions.invoke('verify-captcha', { body: { token: captchaToken } })
    if (error || data?.ok === false) {
      setErrorMsg(data?.error === 'captcha_required' ? 'Kripya verification complete karein.' : 'Verification failed. Dobara try karein.')
      return false
    }
    return true
  }

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!await verifyCaptcha()) return
    setSubmitting(true)
    try {
      const res = await signInWithEmail(loginEmail.trim(), loginPassword)
      if (res.error) {
        // Translate common Supabase error messages to user-friendly Hindi/English
        if (res.error.includes('Invalid login credentials')) {
          setErrorMsg('Email ya password galat hai. Dobara check karein ya naya account banayein.')
        } else if (res.error.includes('Email not confirmed')) {
          setErrorMsg('Aapka email verify nahi hua hai. Pehle signup karein aur email OTP verify karein.')
        } else {
          setErrorMsg(res.error)
        }
        return
      }
      showToast('Welcome back! Login successful.', 'success')
      // Redirect will happen via the useEffect above
    } catch (err: any) {
      setErrorMsg(err?.message || 'Login failed. Please check your credentials.')
    } finally {
      setSubmitting(false)
    }
  }

  // ─── 2. Google OAuth ───────────────────────────────────────────────────────
  const handleGoogleSignIn = async () => {
    setErrorMsg(null)
    try {
      const res = await signInWithGoogle()
      if (res.error) setErrorMsg(res.error)
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google sign-in failed.')
    }
  }

  // ─── 3. Phone Sign In Flow ─────────────────────────────────────────────────
  const handleSendPhoneOtp = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setErrorMsg(null)
    const clean = phoneNumber.replace(/\D/g, '')
    if (clean.length !== 10) {
      showToast('Please enter a valid 10-digit number', 'warning')
      return
    }
    if (!await verifyCaptcha()) return
    setSubmitting(true)
    try {
      const res = await sendMobileOtp(clean)
      if (res.error) {
        setErrorMsg(res.error)
      } else {
        setScreen('phone_otp')
        setPhoneResendIn(45)
        showToast('SMS verification code sent to +91 ' + clean, 'success')
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send SMS code.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyPhoneOtp = async (e?: React.FormEvent, directOtp?: string) => {
    e?.preventDefault()
    setErrorMsg(null)
    const code = (directOtp || phoneOtp).replace(/\D/g, '')
    if (code.length !== 6) {
      showToast('Enter the 6-digit SMS code', 'warning')
      return
    }
    setSubmitting(true)
    try {
      const res = await verifyMobileOtp(phoneNumber, code)
      if (res.error) {
        setErrorMsg(res.error)
        return
      }
      showToast('Phone verified successfully!', 'success')
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid SMS code.')
    } finally {
      setSubmitting(false)
    }
  }

  // ─── 4. Create Account Flow (Name + Phone + Email → OTP → Password) ───────
  const handleStartSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!await verifyCaptcha()) return

    if (!signupName.trim()) {
      showToast('Please enter your full name', 'warning')
      return
    }
    const cleanPhone = signupPhone.replace(/\D/g, '')
    if (cleanPhone.length !== 10) {
      showToast('Please enter a valid 10-digit phone number', 'warning')
      return
    }
    if (!signupEmail.trim() || !signupEmail.includes('@')) {
      showToast('Please enter a valid email address', 'warning')
      return
    }

    setSubmitting(true)
    try {
      // Save pending signup data locally so it persists across setup steps
      try {
        localStorage.setItem('pending_signup_name', signupName.trim())
        localStorage.setItem('pending_signup_phone', cleanPhone)
        localStorage.setItem('pending_signup_email', signupEmail.trim())
      } catch {}

      const res = await sendEmailOtp(signupEmail.trim())
      if (res.error) {
        if (res.error.includes('fetch failed') || res.error.includes('500') || res.error === '{}') {
          setErrorMsg('Verification email send nahi ho paya. Kripya apna sahi active email check karein (jaise Gmail) ya Google Sign-in use karein.')
        } else {
          setErrorMsg(res.error)
        }
      } else {
        setScreen('signup_email_otp')
        setEmailResendIn(45)
        showToast('Verification code sent to ' + signupEmail.trim(), 'success')
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send verification code to email.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyEmailOtp = async (e?: React.FormEvent, directOtp?: string) => {
    e?.preventDefault()
    setErrorMsg(null)
    const code = (directOtp || signupEmailOtp).replace(/\D/g, '')
    if (code.length < 6 || code.length > 8) {
      showToast('Enter the verification code sent to your email', 'warning')
      return
    }
    setSubmitting(true)
    try {
      const res = await verifyEmailOtp(signupEmail.trim(), code)
      if (res.error) {
        setErrorMsg(res.error)
        return
      }
      showToast('Email verified successfully! Now set your password.', 'success')
      setScreen('signup_password')
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid or expired email code.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCompleteSignupPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (newPassword.length < 6) {
      showToast('Password must be at least 6 characters long', 'warning')
      return
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match', 'warning')
      return
    }

    setSubmitting(true)
    try {
      try {
        localStorage.setItem('pending_signup_name', signupName.trim())
        localStorage.setItem('pending_signup_phone', signupPhone.replace(/\D/g, ''))
        localStorage.setItem('pending_signup_email', signupEmail.trim())
      } catch {}

      const res = await setPasswordAndProfile(newPassword, signupName.trim(), signupPhone.trim())
      if (res.error) {
        setErrorMsg(res.error)
        return
      }
      showToast(`Welcome aboard, ${signupName.trim()}! Account created.`, 'success')
      navigate('/setup-profile', { replace: true })
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not set password. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'w-full pl-10 pr-4 py-3 rounded-xl bg-[var(--theme-card,#fff)] border border-[var(--theme-border,#E2E8F0)] text-[var(--theme-text,#0F172A)] text-sm placeholder-[var(--theme-text2,#334155)] focus:outline-none focus:border-[var(--theme-p,#1E293B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--theme-p,#1E293B)_18%,transparent)] transition-all'

  const labelClass = 'block text-xs font-semibold text-[var(--theme-text2,#334155)] mb-1.5'
  const iconClass = 'h-4 w-4 text-[var(--theme-text2,#334155)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
  const backLinkClass =
    'inline-flex items-center gap-1 text-xs font-semibold text-[var(--theme-p,#1E293B)] mb-3 hover:underline cursor-pointer'
  const screenTitleClass = 'text-xl font-bold text-[var(--theme-text,#0F172A)] tracking-tight'
  const screenCopyClass = 'text-xs text-[var(--theme-text2,#334155)] mt-1'

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[var(--theme-bg,#F8FAFC)] font-sans p-4 sm:p-6 transition-colors duration-300">
      <div className="w-full max-w-[440px]">
        <h1 className="sr-only">Sign in to {businessName}</h1>

        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center">
          <Link to="/" className="group flex items-center gap-2.5">
            <span
              className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl shadow-sm transition-transform duration-300 group-hover:-rotate-6"
              style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
            >
              {logoUrl ? (
                <img src={logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Car className="h-5.5 w-5.5 text-white" />
              )}
            </span>
            <span className="text-xl font-black tracking-tight text-[var(--theme-text,#0F172A)]">
              {businessName}
            </span>
          </Link>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] p-6 elev-md sm:p-8">

          {/* Navigation Tabs between Sign In and Create Account — Animate UI */}
          {(screen === 'login' || screen === 'signup_details') && (
            <Tabs
              value={screen === 'login' ? 'login' : 'signup'}
              onValueChange={(value) => {
                setScreen(value === 'login' ? 'login' : 'signup_details')
                setErrorMsg(null)
              }}
              className="mb-6"
            >
              <TabsList className="w-full">
                <TabsTrigger value="login" className="flex-1">Sign In</TabsTrigger>
                <TabsTrigger value="signup" className="flex-1">Create Account</TabsTrigger>
              </TabsList>
            </Tabs>
          )}

          {/* Error Notice */}
          {errorMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
              SCREEN 1: SIGN IN — Email + Password (+ Google + Phone)
          ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */}
          {/* Every screen cross-fades in — one motion language across the flow. */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={screen}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
          {screen === 'login' && (
            <div className="space-y-4">
              {/* Google 1-Click Button */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] py-3 text-xs font-bold text-[var(--theme-text,#0F172A)] shadow-sm transition-all duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] sm:text-sm"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Continue with Google</span>
              </button>

              <button
                type="button"
                onClick={() => { setScreen('phone_input'); setErrorMsg(null) }}
                className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] py-3 text-xs font-bold text-[var(--theme-text,#0F172A)] shadow-sm transition-all duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] sm:text-sm"
              >
                <span>Sign in with Mobile OTP</span>
              </button>

              {/* Divider */}
              <div className="relative my-3 flex items-center">
                <div className="flex-1 border-t border-[var(--theme-border,#E2E8F0)]" />
                <span className="px-3 text-[11px] font-semibold uppercase text-[var(--theme-text2,#334155)]">or with email</span>
                <div className="flex-1 border-t border-[var(--theme-border,#E2E8F0)]" />
              </div>

              {/* Email + Password Login Form */}
              <form onSubmit={handleEmailLogin} className="space-y-3.5">
                <div>
                  <label className={labelClass}>Email Address</label>
                  <div className="relative">
                    <Mail className={iconClass} />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@email.com"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className={labelClass}>Password</label>
                    <Link
                      to="/reset-password"
                      className="text-[11px] font-semibold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70"
                    >
                      Forgot?
                    </Link>
                  </div>
                  <div className="relative">
                    <KeyRound className={iconClass} />
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass + ' pr-10'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:text-[var(--theme-p,#1E293B)]"
                      tabIndex={-1}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="mt-1 w-full"
                  isLoading={submitting}
                  disabled={!loginEmail || !loginPassword}
                >
                  Sign In
                </Button>
              </form>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
              SCREEN 2: CREATE ACCOUNT — STEP 1: NAME, PHONE, EMAIL
          ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */}
          {screen === 'signup_details' && (
            <div className="space-y-4">
              {/* Google 1-Click Button */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] py-3 text-xs font-bold text-[var(--theme-text,#0F172A)] shadow-sm transition-all duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] sm:text-sm"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Continue with Google</span>
              </button>

              {/* Divider */}
              <div className="relative my-2 flex items-center">
                <div className="flex-1 border-t border-[var(--theme-border,#E2E8F0)]" />
                <span className="px-3 text-[11px] font-semibold uppercase text-[var(--theme-text2,#334155)]">or create with email</span>
                <div className="flex-1 border-t border-[var(--theme-border,#E2E8F0)]" />
              </div>

              <form onSubmit={handleStartSignup} className="space-y-3.5">
                <div>
                  <label className={labelClass}>
                    Full Name *
                  </label>
                  <div className="relative">
                    <UserIcon className={iconClass} />
                    <input
                      type="text"
                      required
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>
                    Mobile Number *
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 items-center gap-1 border-r border-[var(--theme-border,#E2E8F0)] pr-2.5 text-xs font-medium text-[var(--theme-text2,#334155)]">
                      <span>🇮🇳</span>
                      <span>+91</span>
                    </div>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      required
                      value={signupPhone}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '')
                        if (v.length <= 10) setSignupPhone(v)
                      }}
                      placeholder="10-digit number"
                      className={inputClass + ' pl-[85px]'}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>
                    Email Address *
                  </label>
                  <div className="relative">
                    <Mail className={iconClass} />
                    <input
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="you@email.com"
                      className={inputClass}
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="mt-2 w-full"
                  isLoading={submitting}
                  disabled={!signupName || signupPhone.length !== 10 || !signupEmail}
                >
                  Verify Email &amp; Continue
                </Button>
              </form>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
              SCREEN 3: CREATE ACCOUNT — STEP 2: EMAIL OTP VERIFICATION
          ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */}
          {screen === 'signup_email_otp' && (
            <div className="space-y-4">
              <div>
                <button
                  type="button"
                  onClick={() => { setScreen('signup_details'); setErrorMsg(null); setSignupEmailOtp('') }}
                  className={backLinkClass}
                >
                  Change details
                </button>
                <h1 className={screenTitleClass}>
                  Verify your email
                </h1>
                <p className={screenCopyClass}>
                  We sent a 6-digit OTP code to <b className="text-[var(--theme-text,#0F172A)]">{signupEmail}</b>
                </p>
              </div>

              <form onSubmit={(e) => handleVerifyEmailOtp(e)} className="space-y-4">
                <OtpInput
                  length={6}
                  value={signupEmailOtp}
                  onChange={setSignupEmailOtp}
                  disabled={submitting}
                  onComplete={(code) => handleVerifyEmailOtp(undefined, code)}
                />

                <div className="flex items-center justify-between text-xs text-[var(--theme-text2,#334155)]">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> Didn't get OTP?
                  </span>
                  <button
                    type="button"
                    disabled={emailResendIn > 0 || submitting}
                    onClick={() => handleStartSignup({ preventDefault: () => {} } as any)}
                    className="cursor-pointer font-semibold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70 disabled:opacity-40"
                  >
                    {submitting && <LoadingCircle className="h-3 w-3" />}
                    {emailResendIn > 0 ? `Resend in ${emailResendIn}s` : 'Resend Email OTP'}
                  </button>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={submitting}
                  disabled={signupEmailOtp.length < 6}
                  >
                    Verify OTP
                  </Button>
              </form>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
              SCREEN 4: CREATE ACCOUNT — STEP 3: SET PASSWORD
          ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */}
          {screen === 'signup_password' && (
            <div className="space-y-5">
              <div>
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <Check className="h-3 w-3" /> Email Verified
                </div>
                <h1 className={screenTitleClass}>
                  Set your password
                </h1>
                <p className={screenCopyClass}>
                  Choose a secure password for your {businessName} account
                </p>
              </div>

              <form onSubmit={handleCompleteSignupPassword} className="space-y-3.5">
                <div>
                  <label className={labelClass}>
                    Password (at least 6 characters)
                  </label>
                  <div className="relative">
                    <KeyRound className={iconClass} />
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      autoFocus
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass + ' pr-10'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:text-[var(--theme-p,#1E293B)]"
                      tabIndex={-1}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className={labelClass}>
                    Confirm Password
                  </label>
                  <div className="relative">
                    <KeyRound className={iconClass} />
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={submitting}
                  disabled={newPassword.length < 6 || newPassword !== confirmPassword}
                  >
                    Complete &amp; Setup Profile
                  </Button>
              </form>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
              SCREEN 5: PHONE LOGIN — NUMBER INPUT
          ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */}
          {screen === 'phone_input' && (
            <div className="space-y-5">
              <div>
                <button
                  type="button"
                  onClick={() => { setScreen('login'); setErrorMsg(null) }}
                  className={backLinkClass}
                >
                  Back to sign in
                </button>
                <h1 className={screenTitleClass}>
                  Sign in with Phone
                </h1>
                <p className={screenCopyClass}>
                  We'll send a 6-digit SMS OTP code to your mobile number
                </p>
              </div>

              <form onSubmit={handleSendPhoneOtp} className="space-y-4">
                <div>
                  <label className={labelClass}>
                    Mobile Number
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 items-center gap-1 border-r border-[var(--theme-border,#E2E8F0)] pr-2.5 text-xs font-medium text-[var(--theme-text2,#334155)]">
                      <span>🇮🇳</span>
                      <span>+91</span>
                    </div>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      required
                      autoFocus
                      disabled={submitting}
                      value={phoneNumber}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '')
                        if (v.length <= 10) setPhoneNumber(v)
                      }}
                      placeholder="10-digit number"
                      className={inputClass + ' pl-[85px]'}
                    />
                  </div>
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--theme-text2,#334155)]">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    Instant passwordless login via SMS OTP
                  </p>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={submitting}
                  disabled={phoneNumber.length !== 10}
                  >
                    Send SMS OTP
                  </Button>
              </form>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
              SCREEN 6: PHONE LOGIN — SMS OTP VERIFICATION
          ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */}
          {screen === 'phone_otp' && (
            <div className="space-y-4">
              <div>
                <button
                  type="button"
                  onClick={() => { setScreen('phone_input'); setPhoneOtp(''); setErrorMsg(null) }}
                  className={backLinkClass}
                >
                  Change number
                </button>
                <h1 className={screenTitleClass}>
                  Enter SMS OTP
                </h1>
                <p className={screenCopyClass}>
                  Sent to <b className="text-[var(--theme-text,#0F172A)]">+91 {phoneNumber}</b>
                </p>
              </div>

              <form onSubmit={(e) => handleVerifyPhoneOtp(e)} className="space-y-4">
                <OtpInput
                  value={phoneOtp}
                  onChange={setPhoneOtp}
                  disabled={submitting}
                  onComplete={(code) => handleVerifyPhoneOtp(undefined, code)}
                />

                <div className="flex items-center justify-between text-xs text-[var(--theme-text2,#334155)]">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> Didn't get SMS?
                  </span>
                  <button
                    type="button"
                    disabled={phoneResendIn > 0 || submitting}
                    onClick={() => handleSendPhoneOtp()}
                    className="cursor-pointer font-semibold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70 disabled:opacity-40"
                  >
                    {submitting && <LoadingCircle className="h-3 w-3" />}
                    {phoneResendIn > 0 ? `Resend in ${phoneResendIn}s` : 'Resend SMS'}
                  </button>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={submitting}
                  disabled={phoneOtp.length !== 6}
                  >
                    Verify &amp; Continue
                  </Button>
              </form>
            </div>
          )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-5 border-t border-[var(--theme-border,#E2E8F0)] pt-4">
            <Turnstile siteKey={captchaSiteKey} onToken={setCaptchaToken} />
          </div>

        </div>

        {/* Footer info */}
        <div className="mt-5 flex items-center justify-between px-2 text-[11px] text-[var(--theme-text2,#334155)]">
          <span>© {new Date().getFullYear()} {businessName}</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy" className="transition-colors duration-200 hover:text-[var(--theme-p,#1E293B)]">Privacy</Link>
            <Link to="/terms" className="transition-colors duration-200 hover:text-[var(--theme-p,#1E293B)]">Terms</Link>
          </div>
        </div>

      </div>
    </div>
  )
}

export default ClientLogin
