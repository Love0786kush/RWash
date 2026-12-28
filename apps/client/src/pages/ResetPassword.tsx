// Password recovery — request a reset link, then set a new password.
//
// Two modes, one card, one motion language (matching the login screen).

import React, { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import { AlertTriangle, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from '../components/ui/button'
import { Input, Label } from '../components/ui/input'

export const ResetPassword: React.FC = () => {
  const navigate = useNavigate()
  const { resetPasswordForEmail, updateUserPassword } = useClientAuth()
  const { showToast } = useToast()

  // Detect if user reached via recovery email link (hash or query contains access_token / type=recovery)
  const isRecoveryLink =
    window.location.hash.includes('type=recovery') ||
    window.location.hash.includes('access_token') ||
    new URLSearchParams(window.location.search).get('type') === 'recovery'

  const [mode, setMode] = useState<'request' | 'update'>(() => {
    return isRecoveryLink ? 'update' : 'request'
  })

  // Mode 1: Request Email Reset Link
  const [email, setEmail] = useState('')
  const [requestSent, setRequestSent] = useState(false)
  const [resendIn, setResendIn] = useState(0)

  // Mode 2: Update Password
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [updateSuccess, setUpdateSuccess] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Listen for Supabase PASSWORD_RECOVERY event
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('update')
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  // Timer for resend email
  useEffect(() => {
    if (resendIn <= 0) return
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  // Handle Send Reset Email Link
  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!email.trim() || !email.includes('@')) {
      showToast('Please enter a valid email address', 'warning')
      return
    }

    setSubmitting(true)
    try {
      const res = await resetPasswordForEmail(email.trim())
      if (res.error) {
        setErrorMsg(res.error)
      } else {
        setRequestSent(true)
        setResendIn(60)
        showToast('Password reset link sent to your email!', 'success')
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send reset email.')
    } finally {
      setSubmitting(false)
    }
  }

  // Handle Set New Password
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (newPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.')
      return
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter.')
      return
    }

    setSubmitting(true)
    try {
      const res = await updateUserPassword(newPassword)
      if (res.error) {
        setErrorMsg(res.error)
      } else {
        setUpdateSuccess(true)
        showToast('Password updated successfully!', 'success')
        setTimeout(() => {
          navigate('/login', { replace: true })
        }, 2500)
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update password. Link might be expired.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[var(--theme-bg,#F8FAFC)] p-4 font-sans transition-colors duration-300 sm:p-6">
      <div className="w-full max-w-[440px]">
        {/* Brand header */}
        <div className="mb-6 flex flex-col items-center">
          <Link to="/" className="group flex items-center gap-2.5">
            <span
              className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl shadow-sm transition-transform duration-300 group-hover:-rotate-6"
              style={{ backgroundColor: 'var(--theme-btn, #1E293B)' }}
            >
              <span className="text-lg font-black text-white">R</span>
            </span>
            <span className="text-xl font-black tracking-tight text-[var(--theme-text,#0F172A)]">
              RWash
            </span>
          </Link>
        </div>

        {/* Card */}
        <div className="rounded-3xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] p-6 elev-md sm:p-8">
          {errorMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              {/* ── REQUEST A RESET LINK ── */}
              {mode === 'request' && (
                <>
                  <div>
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="mb-2.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--theme-p,#1E293B)] transition-opacity hover:opacity-70"
                    >
                      Back to sign in
                    </button>
                    <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
                      Forgot password?
                    </h1>
                    <p className="mt-1 text-xs text-[var(--theme-text2,#334155)]">
                      Enter your registered email address and we'll send a secure reset link.
                    </p>
                  </div>

                  {requestSent ? (
                    <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                        <CheckCircle2 className="h-6 w-6" />
                      </span>
                      <h3 className="text-sm font-bold text-emerald-900">Reset link dispatched</h3>
                      <p className="text-xs leading-relaxed text-emerald-700">
                        We sent a password reset email to <b>{email}</b>. Click the link in your
                        email to choose a new password.
                      </p>
                      <div className="pt-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={resendIn > 0}
                          onClick={handleRequestReset}
                          isLoading={submitting}
                        >
                          {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend Email Link'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleRequestReset} className="space-y-4">
                      <div>
                        <Label htmlFor="reset-email">Email Address</Label>
                        <Input
                          id="reset-email"
                          type="email"
                          required
                          autoFocus
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@email.com"
                        />
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        className="w-full"
                        isLoading={submitting}
                        disabled={!email}
                      >
                        Send Reset Link
                      </Button>
                    </form>
                  )}
                </>
              )}

              {/* ── SET A NEW PASSWORD ── */}
              {mode === 'update' && (
                <>
                  <div>
                    <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
                      Set new password
                    </h1>
                    <p className="mt-1 text-xs text-[var(--theme-text2,#334155)]">
                      Choose a secure password for your RWash account.
                    </p>
                  </div>

                  {updateSuccess ? (
                    <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                        <CheckCircle2 className="h-6 w-6" />
                      </span>
                      <h3 className="text-sm font-bold text-emerald-900">
                        Password successfully updated
                      </h3>
                      <p className="text-xs text-emerald-700">
                        Redirecting you to login with your new password...
                      </p>
                      <Button
                        onClick={() => navigate('/login', { replace: true })}
                        className="w-full"
                      >
                        Go to Login Now
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleUpdatePassword} className="space-y-4">
                      <div>
                        <Label htmlFor="new-password">New Password (min 6 characters) *</Label>
                        <div className="relative">
                          <Input
                            id="new-password"
                            type={showNewPassword ? 'text' : 'password'}
                            required
                            autoFocus
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="••••••••"
                            className="pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:text-[var(--theme-p,#1E293B)]"
                            tabIndex={-1}
                            aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          >
                            {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <Label htmlFor="confirm-password">Confirm New Password *</Label>
                        <div className="relative">
                          <Input
                            id="confirm-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="••••••••"
                            className="pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:text-[var(--theme-p,#1E293B)]"
                            tabIndex={-1}
                            aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                          >
                            {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        {confirmPassword && newPassword !== confirmPassword && (
                          <p className="mt-1 text-[11px] text-rose-600">Passwords do not match.</p>
                        )}
                      </div>

                      <Button
                        type="submit"
                        size="lg"
                        className="w-full"
                        isLoading={submitting}
                        disabled={newPassword.length < 6 || newPassword !== confirmPassword}
                      >
                        Save New Password
                      </Button>
                    </form>
                  )}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <p className="mt-5 text-center text-[11px] text-[var(--theme-text2,#334155)]">
          Secured with end-to-end Supabase authentication.
        </p>
      </div>
    </div>
  )
}

export default ResetPassword
