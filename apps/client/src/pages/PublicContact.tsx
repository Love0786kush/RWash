// Public contact page.
//
// The form uses the shared Input / Textarea / Button, so its controls are the
// same size as every other form in the app. The submit button shows only a
// spinner while it is sending.

import React, { useEffect, useState } from 'react'
import { MapPin, Mail, Phone } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Input, Label, Textarea } from '../components/ui/input'
import { Reveal } from '../components/Motion'
import { Turnstile } from '../components/Turnstile'
import { heading, page, space, text } from '../lib/size'

export const PublicContact: React.FC = () => {
  const [businessName, setBusinessName] = useState('RWash')
  const [phone, setPhone] = useState('7852081659')
  const [email, setEmail] = useState('rwash.care@gmail.com')
  const [address, setAddress] = useState('Jhalana Doongri, near RIICO, Jaipur')
  const [loading, setLoading] = useState(true)

  // Form states
  const [name, setName] = useState('')
  const [emailField, setEmailField] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [captchaSiteKey, setCaptchaSiteKey] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)

  const { showToast } = useToast()

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const { data, error } = await supabase
          .from('public_settings')
          .select('business_name, phone_number, email, address, social_links')
          .eq('id', 1)
          .single()

        if (data && !error) {
          if (data.business_name) setBusinessName(data.business_name)
          if (data.phone_number) setPhone(data.phone_number)
          if (data.email) setEmail(data.email)
          if (data.address) setAddress(data.address)
          setCaptchaSiteKey((data.social_links as any)?.captcha?.site_key || '')
        }
      } catch (err) {
        console.error('Settings load error:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchSettings()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name || !emailField || !message) {
      showToast('Please fill in all fields', 'warning')
      return
    }
    if (!/^\S+@\S+\.\S+$/.test(emailField)) {
      showToast('Please enter a valid email address', 'warning')
      return
    }

    setSubmitting(true)
    try {
      const { data, error } = await supabase.functions.invoke('verify-captcha', {
        body: { token: captchaToken },
      })
      if (error || data?.ok === false) {
        showToast(
          data?.error === 'captcha_required'
            ? 'Please complete the verification'
            : 'Verification failed. Please try again.',
          'warning'
        )
        return
      }
      setSuccess(true)
      showToast('Message sent successfully! We will reply shortly.', 'success')
      setName('')
      setEmailField('')
      setMessage('')
    } catch {
      showToast('Could not send your message. Please try again.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <span className="loader-ring" role="status" aria-label="Loading" />
      </div>
    )
  }

  const contactRows = [
    phone && {
      icon: <Phone className="h-4 w-4" aria-hidden="true" />,
      label: 'Phone',
      value: `+91 ${phone}`,
    },
    email && {
      icon: <Mail className="h-4 w-4" aria-hidden="true" />,
      label: 'Email',
      value: email,
    },
    address && {
      icon: <MapPin className="h-4 w-4" aria-hidden="true" />,
      label: 'Wash center',
      value: address,
    },
  ].filter(Boolean) as Array<{ icon: React.ReactNode; label: string; value: string }>

  return (
    <div className={`${page.shell} ${space.section}`}>
      <Reveal className="mx-auto max-w-xl space-y-3 text-center">
        <span className={`font-extrabold uppercase tracking-[0.2em] text-[var(--theme-p,#1E293B)] ${text.body}`}>
          We reply within 24 business hours
        </span>
        <h1 className={`font-black uppercase tracking-tight ${heading.page}`}>Contact our team</h1>
        <p className={`font-medium text-[var(--theme-text2,#334155)] ${text.bodyLg}`}>
          Have a question about a package, a booking or your vehicle? Send us a note or visit the wash center.
        </p>
      </Reveal>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* ── Details ───────────────────────────────────────────────────── */}
        <div className="space-y-6">
          <Card size="lg" className="space-y-6">
            <h2 className={`font-extrabold uppercase tracking-tight ${text.lead}`}>
              {businessName} wash center
            </h2>

            <ul className="space-y-4">
              {contactRows.map((row) => (
                <li key={row.label} className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] text-[var(--theme-p,#1E293B)]">
                    {row.icon}
                  </span>
                  <span className="min-w-0">
                    <span className={`block font-bold uppercase tracking-wider text-[var(--theme-text2,#334155)] ${text.micro}`}>
                      {row.label}
                    </span>
                    <span className="mt-0.5 block font-semibold leading-relaxed">{row.value}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <div
            className="h-72 overflow-hidden border border-[var(--theme-border,#E2E8F0)] elev-sm"
            style={{ borderRadius: 'var(--card-radius, 22px)' }}
          >
            <iframe
              title="Google Map"
              src="https://maps.google.com/maps?q=Jhalana%20Doongri%20RIICO%20Jaipur&t=&z=15&ie=UTF8&iwloc=&output=embed"
              width="100%"
              height="100%"
              style={{ border: 0 }}
              allowFullScreen={false}
              loading="lazy"
            />
          </div>
        </div>

        {/* ── Form ──────────────────────────────────────────────────────── */}
        <Card size="lg">
          <div className="space-y-1">
            <h2 className={`font-extrabold tracking-tight ${text.lead}`}>Send an inquiry</h2>
            <p className={`font-medium text-[var(--theme-text2,#334155)] ${text.body}`}>
              We reply within 24 business hours.
            </p>
          </div>

          {success && (
            <p className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 font-medium text-emerald-800">
              Your inquiry was sent successfully! Our representative will reply shortly.
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <Label htmlFor="contact-name">Your full name</Label>
              <Input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. John Doe"
                autoComplete="name"
              />
            </div>

            <div>
              <Label htmlFor="contact-email">Email address</Label>
              <Input
                id="contact-email"
                type="email"
                required
                value={emailField}
                onChange={(e) => setEmailField(e.target.value)}
                placeholder="e.g. john@gmail.com"
                autoComplete="email"
              />
            </div>

            <div>
              <Label htmlFor="contact-message">Message inquiry</Label>
              <Textarea
                id="contact-message"
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe your question in detail..."
              />
            </div>

            <Turnstile siteKey={captchaSiteKey} onToken={setCaptchaToken} />

            <Button type="submit" size="lg" isLoading={submitting} className="w-full">
              Send Message
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
