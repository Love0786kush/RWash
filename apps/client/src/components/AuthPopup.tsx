// Auth popup — Flipkart-style right side login panel.
//
// The header auth button (and any /login or /signup deep link) opens this
// panel instead of navigating to a full page. Phone OTP is the default path
// (Auth owns the code via the send-sms hook); email/password + Google are
// one toggle away.
import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, Phone, ShieldCheck, X } from 'lucide-react'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
} from './ui/drawer'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/input'
import { authService } from '../services/authService'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'

type Mode = 'phone' | 'otp' | 'email'

interface AuthPopupProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const AuthPopup: React.FC<AuthPopupProps> = ({ open, onOpenChange }) => {
  const { showToast } = useToast()
  const [mode, setMode] = useState<Mode>('phone')
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => onOpenChange(false)

  const finishAuth = (message: string) => {
    showToast(message, 'success')
    close()
  }

  const handleSendOtp = async () => {
    setError(null)
    if (phone.replace(/\D/g, '').slice(-10).length !== 10) {
      setError('Enter a valid 10-digit mobile number.')
      return
    }
    setBusy(true)
    const { error: err } = await authService.sendPhoneOtp(phone)
    setBusy(false)
    if (err) {
      setError(err)
      return
    }
    showToast('OTP sent — check your SMS.', 'success')
    setMode('otp')
  }

  const handleVerifyOtp = async () => {
    setError(null)
    if (otp.trim().length < 4) {
      setError('Enter the complete OTP.')
      return
    }
    setBusy(true)
    const { error: err } = await authService.verifyPhoneOtp(phone, otp)
    setBusy(false)
    if (err) {
      setError(err)
      return
    }
    finishAuth('Welcome to RWash!')
  }

  const handleEmailSubmit = async () => {
    setError(null)
    if (!email.includes('@') || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.')
      return
    }
    setBusy(true)
    if (emailMode === 'signup') {
      const { error: err } = await authService.signUpWithEmail(email, password, fullName.trim() || 'RWash Customer')
      setBusy(false)
      if (err) {
        setError(err)
        return
      }
      showToast('Account created — confirm your email, then sign in.', 'success')
      setEmailMode('signin')
      return
    }
    const { error: err } = await authService.signInWithEmail(email, password)
    setBusy(false)
    if (err) {
      setError(err)
      return
    }
    finishAuth('Welcome back to RWash!')
  }

  const handleGoogle = async () => {
    setError(null)
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/dashboard` },
    })
    if (err) setError(err.message)
  }

  const phoneValid = phone.replace(/\D/g, '').slice(-10).length === 10
  const emailValid = email.includes('@') && password.length >= 6 && (emailMode === 'signin' || fullName.trim().length >= 2)

  return (
    <Drawer direction="right" open={open} onOpenChange={onOpenChange}>
      <DrawerPortal>
        <DrawerOverlay />
        <DrawerContent className="inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto rounded-none border-l-0 border-t-0 border-b-0 px-6 pb-8 pt-6">
          <DrawerTitle className="sr-only">Login to RWash</DrawerTitle>

          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-black tracking-tight text-[var(--theme-text,#0F172A)]">
                Log in to book your wash
              </h2>
              <p className="mt-1 text-sm font-medium text-[var(--theme-text2,#334155)]">
                Book, track and manage your doorstep services easily.
              </p>
            </div>
            <DrawerClose asChild>
              <button
                type="button"
                aria-label="Close login panel"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--theme-border,#E2E8F0)] transition-colors hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-p,#1E293B)]"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </DrawerClose>
          </div>

          {mode === 'phone' && (
            <div className="mt-8 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="auth-popup-phone" className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    Phone Number
                  </Label>
                  <button
                    type="button"
                    onClick={() => { setMode('email'); setError(null) }}
                    className="text-xs font-bold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-75"
                  >
                    Use Email-ID
                  </button>
                </div>
                <div className="flex overflow-hidden rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] focus-within:ring-2 focus-within:ring-[var(--theme-p,#1E293B)]">
                  <span className="flex items-center border-r border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)] px-3.5 text-sm font-black text-[var(--theme-text,#0F172A)]">
                    +91
                  </span>
                  <input
                    id="auth-popup-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                    placeholder="Phone Number"
                    className="h-12 min-w-0 flex-1 bg-transparent px-3.5 text-sm font-semibold text-[var(--theme-text,#0F172A)] outline-none placeholder:text-[var(--theme-text2,#334155)]/60"
                  />
                </div>
              </div>

              <p className="text-[11px] font-medium leading-relaxed text-[var(--theme-text2,#334155)]">
                By continuing, you confirm that you agree to RWash{' '}
                <Link to="/terms" onClick={close} className="font-bold text-[var(--theme-p,#1E293B)] underline-offset-2 hover:underline">
                  Terms of Use
                </Link>{' '}
                and{' '}
                <Link to="/privacy" onClick={close} className="font-bold text-[var(--theme-p,#1E293B)] underline-offset-2 hover:underline">
                  Privacy Policy
                </Link>
                .
              </p>

              {error && <p className="text-xs font-bold text-rose-600">{error}</p>}

              <Button
                type="button"
                size="lg"
                className="w-full rounded-xl"
                disabled={!phoneValid || busy}
                onClick={() => void handleSendOtp()}
              >
                {busy ? 'Sending OTP…' : 'Continue'}
              </Button>

              <div className="flex items-center gap-3 text-[10px] font-black uppercase tracking-widest text-[var(--theme-text2,#334155)]">
                <span className="h-px flex-1 bg-[var(--theme-border,#E2E8F0)]" />
                or continue with
                <span className="h-px flex-1 bg-[var(--theme-border,#E2E8F0)]" />
              </div>
              <Button type="button" variant="outline" size="lg" className="w-full rounded-xl" onClick={() => void handleGoogle()}>
                Continue with Google
              </Button>
              <p className="text-center text-xs font-semibold text-[var(--theme-text2,#334155)]">
                New to RWash? OTP se sign-in karte hi account ban jayega.
              </p>
            </div>
          )}

          {mode === 'otp' && (
            <div className="mt-8 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="auth-popup-otp" className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Enter OTP sent to +91 {phone}
                </Label>
                <Input
                  id="auth-popup-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  placeholder="• • • • • •"
                  className="h-14 text-center text-xl font-black tracking-[0.4em]"
                />
              </div>
              {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
              <Button
                type="button"
                size="lg"
                className="w-full rounded-xl"
                disabled={otp.trim().length < 4 || busy}
                onClick={() => void handleVerifyOtp()}
              >
                {busy ? 'Verifying…' : 'Verify & Continue'}
              </Button>
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--theme-text2,#334155)]">
                <button type="button" onClick={() => void handleSendOtp()} className="font-bold text-[var(--theme-p,#1E293B)] hover:opacity-75">
                  Resend OTP
                </button>
                <button type="button" onClick={() => { setMode('phone'); setError(null) }} className="font-bold text-[var(--theme-p,#1E293B)] hover:opacity-75">
                  Wrong number? Change
                </button>
              </div>
            </div>
          )}

          {mode === 'email' && (
            <div className="mt-8 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--theme-text,#0F172A)]">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  {emailMode === 'signin' ? 'Sign in with Email' : 'Create account'}
                </span>
                <button
                  type="button"
                  onClick={() => { setMode('phone'); setError(null) }}
                  className="text-xs font-bold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-75"
                >
                  Use Phone OTP
                </button>
              </div>

              {emailMode === 'signup' && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="auth-popup-name">Full Name</Label>
                  <Input id="auth-popup-name" type="text" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" />
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="auth-popup-email">Email Address</Label>
                <Input id="auth-popup-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="auth-popup-password">Password</Label>
                <Input id="auth-popup-password" type="password" autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              </div>

              {error && <p className="text-xs font-bold text-rose-600">{error}</p>}

              <Button
                type="button"
                size="lg"
                className="w-full rounded-xl"
                disabled={!emailValid || busy}
                onClick={() => void handleEmailSubmit()}
              >
                {busy ? 'Please wait…' : emailMode === 'signin' ? 'Sign In' : 'Create Account'}
              </Button>

              <p className="text-center text-xs font-semibold text-[var(--theme-text2,#334155)]">
                {emailMode === 'signin' ? 'New here? ' : 'Already have an account? '}
                <button
                  type="button"
                  onClick={() => { setEmailMode(emailMode === 'signin' ? 'signup' : 'signin'); setError(null) }}
                  className="font-bold text-[var(--theme-p,#1E293B)] hover:opacity-75"
                >
                  {emailMode === 'signin' ? 'Create account' : 'Sign in'}
                </button>
              </p>
            </div>
          )}
        </DrawerContent>
      </DrawerPortal>
    </Drawer>
  )
}
