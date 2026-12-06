import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  RiArrowRightUpLine,
  RiEyeLine,
  RiEyeOffLine,
  RiLock2Line,
  RiLockPasswordLine,
  RiMailLine,
  RiShieldCheckLine,
} from '@remixicon/react'
import { Alert } from '../components/Alert'
import { getSettings } from '../lib/settingsCache'
import { applyTheme } from '../utils/themeHelper'
import { Button } from '@/components/base/buttons/button'
import { Input, InputBase, TextField } from '@/components/base/input/input'
import { Label } from '@/components/base/input/label'
import { SpinnerGlyph } from '@/components/base/spinner/spinner'
import { cx } from '@/utils/cx'

export const Login: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { signInWithEmail } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [businessName, setBusinessName] = useState('RWash')

  // Auth screen bhi DB theme par — bina login ke brand colour + logo load karo
  useEffect(() => {
    const loadBranding = async () => {
      try {
        const data = await getSettings()
        if (data) {
          if (data.business_name) setBusinessName(data.business_name)
          if (data.social_links?.theme_config) applyTheme(data.social_links.theme_config)
          else if (data.social_links?.theme_color) applyTheme(data.social_links.theme_color)
        }
      } catch { /* default theme */ }
    }
    loadBranding()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (!email || !password) {
      showToast('Please fill in all fields', 'warning')
      return
    }

    setIsSubmitting(true)
    try {
      const { error } = await signInWithEmail(email, password)
      if (error) throw new Error(error)
      showToast('Welcome back, Admin!', 'success')
      navigate('/')
    } catch (err: any) {
      const msg = err.message || 'Invalid credentials'
      setErrorMsg(msg)
      showToast(msg, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background-full font-sans">
      {/* Full-bleed brand photo */}
      <img
        src="/auth/hero.webp"
        alt=""
        aria-hidden
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full select-none object-cover"
      />
      {/* Scrims: keep the photo readable behind text and the card */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,9,12,0.82) 0%, rgba(8,9,12,0.42) 44%, rgba(8,9,12,0.9) 100%)',
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 85% at 78% 18%, rgba(8,9,12,0) 34%, rgba(8,9,12,0.55) 100%)',
        }}
      />

      <header className="relative z-20 flex items-center justify-between gap-4 px-5 py-5 sm:px-8 sm:py-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-text-white/20 bg-background-primary-default p-1 shadow-sm">
            <img src="/auth/logo.png" alt="" aria-hidden className="size-full object-contain" />
          </span>
          <span className="truncate text-body-2-semibold text-text-white">
            {businessName}
            <span className="ms-2 hidden text-text-white/55 sm:inline">Admin</span>
          </span>
        </div>

        <a
          href="https://rwash.pages.dev"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-text-white/25 px-3.5 py-1.5 text-caption-1-semibold text-text-white/85 no-underline transition-colors hover:border-text-white/50 hover:text-text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-white/60"
        >
          Back to site
          <RiArrowRightUpLine className="size-3.5" aria-hidden />
        </a>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-8 sm:px-8">
        <div className="grid w-full items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-20">
          <div className="hidden lg:block">
            <p className="text-caption-1-semibold uppercase tracking-[0.32em] text-text-white/60">
              {businessName} Owner Console
            </p>
            <h2 className="mt-5 text-display-3-semibold text-text-white">Welcome back.</h2>
            <p className="mt-4 max-w-sm text-body-regular leading-relaxed text-text-white/70">
              Sign in to manage bookings, customers, offers and daily revenue — all from one place.
            </p>
            <div className="mt-10 flex items-center gap-3 text-caption-1-regular text-text-white/50">
              <span className="h-px w-10 bg-text-white/30" aria-hidden />
              Doorstep detailing, running smoothly.
            </div>
          </div>

          <div className="mx-auto w-full max-w-[420px] lg:mx-0">
            <div className="animate-fade-in rounded-3xl border border-separator-border bg-background-primary-default p-6 shadow-[0_32px_80px_-28px_rgba(4,6,10,0.65)] sm:p-8">
              <div className="flex flex-col items-center text-center">
                <div className="mb-5 grid size-16 place-items-center overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default p-2 shadow-sm">
                  <img
                    src="/auth/logo.png"
                    alt={`${businessName} logo`}
                    className="size-full object-contain"
                  />
                </div>
                <h1 className="text-display-4-semibold tracking-tight text-text-primary">
                  {businessName}
                </h1>
                <p className="mt-2 text-caption-1-semibold uppercase tracking-[0.24em] text-text-tertiary">
                  Admin Control Panel
                </p>
              </div>

              {errorMsg && (
                <div className="mt-6">
                  <Alert type="error" message={errorMsg} onClose={() => setErrorMsg(null)} />
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-7 space-y-5">
                <Input
                  label="Email Address"
                  type="email"
                  isRequired
                  value={email}
                  onChange={setEmail}
                  placeholder="admin@rwash.com"
                  leadingIcon={RiMailLine}
                  autoComplete="username"
                  autoFocus
                />

                <TextField value={password} onChange={setPassword} isRequired className="w-full">
                  <Label>Password</Label>
                  <InputBase
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    leadingIcon={RiLock2Line}
                    trailingAddon={
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className={cx(
                          'flex cursor-pointer items-center pe-2 text-text-tertiary transition-colors hover:text-text-primary',
                          'outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                        )}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        title={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <RiEyeOffLine className="size-4" aria-hidden />
                        ) : (
                          <RiEyeLine className="size-4" aria-hidden />
                        )}
                      </button>
                    }
                  />
                </TextField>

                <Button
                  type="submit"
                  variant="primary"
                  disabled={isSubmitting}
                  className="w-full py-2.5 tracking-wide"
                  style={{ backgroundColor: 'var(--theme-btn)', color: 'var(--theme-btn-text)' }}
                >
                  {isSubmitting ? (
                    <>
                      <SpinnerGlyph size="sm" className="text-text-white" />
                      Signing in…
                    </>
                  ) : (
                    'Sign In'
                  )}
                </Button>
              </form>

              <div className="mt-6 flex items-start gap-2 border-t border-separator-border pt-5 text-caption-1-regular text-text-tertiary">
                <RiShieldCheckLine className="mt-px size-4 shrink-0" aria-hidden />
                <p>Authorised activities are monitored and logged.</p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-5 pb-6 text-center text-caption-2-regular text-text-white/50 sm:px-8">
        © {new Date().getFullYear()} {businessName}. All rights reserved.
      </footer>
    </div>
  )
}
