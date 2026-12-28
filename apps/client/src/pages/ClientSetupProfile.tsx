// Profile setup — the one-screen onboarding for a new customer.
//
// Same visual language as the login screen: one card, theme tokens, an
// AnimatePresence entrance, and a spinner-only submit state.

import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { compressImageWithStats } from '../utils/imageCompressor'
import { Button } from '../components/ui/button'
import { Input, Label } from '../components/ui/input'

export const ClientSetupProfile: React.FC = () => {
  const navigate = useNavigate()
  const { user, customer, profile, isProfileComplete, saveCompleteProfile, loading: authLoading } = useClientAuth()
  const { showToast } = useToast()

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Personal Info - initialize immediately from localStorage fallback if available
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('pending_signup_name') || ''
    } catch {
      return ''
    }
  })

  const [phone, setPhone] = useState(() => {
    try {
      const raw = localStorage.getItem('pending_signup_phone') || ''
      return raw.replace(/\D/g, '').slice(-10)
    } catch {
      return ''
    }
  })

  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('pending_signup_email') || ''
    } catch {
      return ''
    }
  })

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Pre-fill existing user info & retain create-account data
  useEffect(() => {
    let savedName = ''
    let savedPhone = ''
    let savedEmail = ''
    try {
      savedName = localStorage.getItem('pending_signup_name') || ''
      savedPhone = localStorage.getItem('pending_signup_phone') || ''
      savedEmail = localStorage.getItem('pending_signup_email') || ''
    } catch {}

    if (user) {
      const meta = user.user_metadata || {}
      const existingName =
        profile?.full_name ||
        customer?.name ||
        meta.full_name ||
        meta.name ||
        savedName ||
        ''

      const existingPhone =
        profile?.phone_number ||
        customer?.phone ||
        user.phone ||
        meta.phone ||
        meta.phone_number ||
        savedPhone ||
        ''

      const existingEmail =
        profile?.email ||
        customer?.email ||
        user.email ||
        meta.email ||
        savedEmail ||
        ''

      const existingAvatar =
        profile?.avatar_url ||
        customer?.avatar_url ||
        meta.avatar_url ||
        meta.picture ||
        null

      if (existingName && existingName !== 'Customer') {
        setName(existingName)
      } else if (savedName) {
        setName(savedName)
      }

      if (existingPhone) {
        const clean = existingPhone.replace(/\D/g, '')
        setPhone(clean.slice(-10))
      } else if (savedPhone) {
        setPhone(savedPhone.replace(/\D/g, '').slice(-10))
      }

      if (existingEmail) {
        setEmail(existingEmail)
      } else if (savedEmail) {
        setEmail(savedEmail)
      }

      if (existingAvatar) {
        setAvatarUrl(existingAvatar)
      }
    } else {
      if (savedName) setName(savedName)
      if (savedPhone) setPhone(savedPhone.replace(/\D/g, '').slice(-10))
      if (savedEmail) setEmail(savedEmail)
    }
  }, [user, profile, customer])

  // If user is already complete and verified, redirect directly to dashboard
  useEffect(() => {
    if (!authLoading && user && isProfileComplete) {
      navigate('/dashboard', { replace: true })
    }
  }, [authLoading, user, isProfileComplete, navigate])

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      showToast('Maximum photo size is 5MB', 'warning')
      return
    }
    setUploadingAvatar(true)
    try {
      const result = await compressImageWithStats(file, { maxWidth: 450, maxHeight: 450, maxSizeMB: 0.5 })
      const ext = result.file.type === 'image/png' ? 'png' : result.file.type === 'image/webp' ? 'webp' : 'jpg'
      if (!user?.id) throw new Error('Please sign in again to upload a photo')
      const path = `avatars/${user.id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('rwash-images')
        .upload(path, result.file, { contentType: result.file.type, upsert: false })

      if (!upErr) {
        const { data } = supabase.storage.from('rwash-images').getPublicUrl(path)
        setAvatarUrl(data.publicUrl)
      } else {
        // Never fall back to a base64 data-URL — it bloats the database row and
        // breaks the column limits. Surface the real failure instead.
        console.warn('Avatar upload failed:', upErr)
        showToast('Photo upload failed. Please try a different image.', 'error')
      }
    } catch (err: any) {
      console.warn('Avatar processing failed:', err)
      showToast('Could not process that photo. Please try another image.', 'error')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setErrorMsg(null)

    // Validations
    const cleanName = name.trim()
    if (cleanName.length < 2 || cleanName.toLowerCase() === 'customer') {
      showToast('Please enter your full name', 'warning')
      return
    }
    const cleanPhone = phone.replace(/\D/g, '')
    if (cleanPhone.length !== 10) {
      showToast('Please enter a valid 10-digit mobile number', 'warning')
      return
    }
    const cleanEmail = email.trim()
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      showToast('Please enter a valid email address', 'warning')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail || undefined,
        avatarUrl: avatarUrl || undefined,
      }

      const res = await saveCompleteProfile(payload)
      if (res.error) {
        setErrorMsg(res.error)
        showToast(res.error, 'error')
      } else {
        // Clear pending signup local cache
        try {
          localStorage.removeItem('pending_signup_name')
          localStorage.removeItem('pending_signup_phone')
          localStorage.removeItem('pending_signup_email')
        } catch {}

        showToast(`Profile setup complete! Welcome, ${name.trim()}!`, 'success')
        navigate('/dashboard', { replace: true })
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to complete profile setup.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[var(--theme-bg,#F8FAFC)] p-4 py-10 font-sans transition-colors duration-300 sm:p-6">
      <motion.div
        className="w-full max-w-lg"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Header */}
        <div className="mb-6 text-center">
          <span
            className="mb-3 inline-flex items-center rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em]"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--theme-p, #1E293B) 12%, transparent)',
              color: 'var(--theme-p, #1E293B)',
            }}
          >
            Profile Setup
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--theme-text,#0F172A)] sm:text-3xl">
            Complete your profile
          </h1>
          <p className="mx-auto mt-1.5 max-w-sm text-xs text-[var(--theme-text2,#334155)] sm:text-sm">
            Just verify your name and contact details to get your doorstep car wash booked in seconds.
          </p>
        </div>

        {/* Card */}
        <div className="rounded-3xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] p-6 elev-lg sm:p-8">
          {errorMsg && (
            <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Avatar */}
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_5%,transparent)] p-4 sm:flex-row">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="group relative shrink-0 cursor-pointer rounded-full"
                aria-label="Upload a profile photo"
              >
                <span
                  className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 bg-[var(--theme-card,#fff)] transition-shadow duration-300 group-hover:elev-sm"
                  style={{
                    borderColor: avatarUrl ? 'var(--theme-p, #1E293B)' : 'var(--theme-border, #E2E8F0)',
                  }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xl font-black text-[var(--theme-text2,#334155)]">
                      {name.trim().substring(0, 2).toUpperCase() || 'CU'}
                    </span>
                  )}
                </span>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarChange}
                />
              </button>

              <div className="text-center sm:text-left">
                <p className="text-sm font-bold text-[var(--theme-text,#0F172A)]">Profile photo</p>
                <p className="mt-0.5 text-xs text-[var(--theme-text2,#334155)]">
                  {uploadingAvatar ? 'Compressing & uploading...' : 'Upload a profile photo (optional)'}
                </p>
                {avatarUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-1 text-rose-600"
                    onClick={() => setAvatarUrl(null)}
                  >
                    Remove photo
                  </Button>
                )}
              </div>
            </div>

            {/* Fields */}
            <div className="space-y-4">
              <div>
                <Label htmlFor="setup-name">Full Name *</Label>
                <Input
                  id="setup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                />
              </div>

              <div>
                <Label htmlFor="setup-phone">Mobile Number (Calling & WhatsApp) *</Label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5 border-r border-[var(--theme-border,#E2E8F0)] pr-2.5 text-xs font-semibold text-[var(--theme-text2,#334155)]">
                    <span>🇮🇳</span>
                    <span>+91</span>
                  </div>
                  <Input
                    id="setup-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={phone}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '')
                      if (v.length <= 10) setPhone(v)
                    }}
                    placeholder="9876543210"
                    className="pl-[88px] font-medium tracking-wide"
                  />
                  {phone.length === 10 && (
                    <CheckCircle2 className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500" />
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[var(--theme-text2,#334155)]">
                  Used by our detailing technician to coordinate your doorstep service.
                </p>
              </div>

              <div>
                <Label htmlFor="setup-email">
                  Email Address{' '}
                  <span className="text-[11px] font-normal normal-case tracking-normal text-[var(--theme-text2,#334155)]">
                    (for invoices & receipts)
                  </span>
                </Label>
                <Input
                  id="setup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                />
              </div>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={submitting}
                disabled={!name.trim() || phone.replace(/\D/g, '').length !== 10}
              >
                Complete Setup & Go to Dashboard
              </Button>

              <p className="mt-3 text-center text-[11px] text-[var(--theme-text2,#334155)]">
                Your personal information is stored securely.
              </p>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  )
}

export default ClientSetupProfile
