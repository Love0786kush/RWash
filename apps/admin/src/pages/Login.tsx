import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { RiCarLine, RiEyeLine, RiEyeOffLine, RiLockPasswordLine, RiMailLine } from '@remixicon/react'
import { Alert } from '../components/Alert'
import { supabase } from '../lib/supabase'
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
  const [logoUrl, setLogoUrl] = useState('')

  // Auth screen bhi DB theme par — bina login ke brand color + logo load karo
  useEffect(() => {
    const loadBranding = async () => {
      try {
        const data = await getSettings()
        if (data) {
          if (data.business_name) setBusinessName(data.business_name)
          if (data.logo_url) setLogoUrl(data.logo_url)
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
    <div
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background-full p-4 font-sans"
      style={{ backgroundColor: 'var(--theme-bg)' }}
    >
      <div
        aria-hidden
        className="absolute left-1/4 top-1/4 size-72 rounded-full opacity-20 blur-3xl sm:size-96"
        style={{ backgroundColor: 'var(--theme-p)' }}
      />
      <div
        aria-hidden
        className="absolute bottom-1/4 right-1/4 size-72 rounded-full opacity-10 blur-3xl sm:size-96"
        style={{ backgroundColor: 'var(--theme-accent)' }}
      />

      <div
        className="animate-fade-in relative z-10 w-full max-w-md space-y-6 rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-2xl backdrop-blur-xl"
        style={{ backgroundColor: 'var(--theme-card)', borderColor: 'var(--theme-border)' }}
      >
        <div className="flex flex-col items-center text-center">
          <div
            className="mb-4 flex size-16 items-center justify-center overflow-hidden rounded-2xl bg-button-primary text-text-white shadow-lg"
            style={{ backgroundColor: 'var(--theme-btn)', color: 'var(--theme-btn-text)' }}
          >
            {logoUrl ? (
              <img src={logoUrl} alt="Logo" className="size-full object-cover" />
            ) : (
              <RiCarLine className="size-8" aria-hidden />
            )}
          </div>
          <h1
            className="text-display-4-semibold tracking-tight text-text-primary"
            style={{ color: 'var(--theme-text)' }}
          >
            {businessName}
          </h1>
          <p
            className="mt-1.5 text-body-2-semibold uppercase tracking-[0.22em] text-text-secondary"
            style={{ color: 'var(--theme-text2)' }}
          >
            Admin Control Panel
          </p>
        </div>

        {errorMsg && (
          <Alert type="error" message={errorMsg} onClose={() => setErrorMsg(null)} />
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <Input
            label="Email Address"
            type="email"
            isRequired
            value={email}
            onChange={setEmail}
            placeholder="admin@rwash.com"
            leadingIcon={RiMailLine}
            autoComplete="username"
          />

          <TextField
            value={password}
            onChange={setPassword}
            isRequired
            className="w-full"
          >
            <Label>Password</Label>
            <InputBase
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              autoComplete="current-password"
              leadingIcon={RiLockPasswordLine}
              trailingAddon={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className={cx(
                    'flex cursor-pointer items-center pe-2 text-text-secondary opacity-60 transition-opacity hover:opacity-100',
                    'outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                  )}
                  style={{ color: 'var(--theme-text2)' }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <RiEyeOffLine className="size-4" aria-hidden /> : <RiEyeLine className="size-4" aria-hidden />}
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
                <SpinnerGlyph size="sm" className="text-white" />
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </Button>
        </form>

        <div
          className="text-center text-body-2-regular text-text-secondary opacity-70"
          style={{ color: 'var(--theme-text2)' }}
        >
          Authorized activities are monitored and logged.
        </div>
      </div>
    </div>
  )
}
