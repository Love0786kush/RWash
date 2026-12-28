// Account profile — personal details and password.
//
// Two panels, one shared kit, no icons in buttons. The photo uploader keeps
// the no-base64-fallback rule: a storage failure surfaces as an error.

import React, { useEffect, useState } from 'react'
import { useClientAuth } from '../context/ClientAuthContext'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Spinner } from '../components/Spinner'
import { compressImageWithStats } from '../utils/imageCompressor'
import { Button, LoadingCircle } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Input, Label } from '../components/ui/input'
import { Reveal } from '../components/Motion'

const PANEL_TITLE =
  'text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--theme-text2,#334155)]'

export const ClientProfile: React.FC = () => {
  const { user, customer, refreshProfile } = useClientAuth()
  const { showToast } = useToast()

  // Form states
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)

  // Password change state
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)

  useEffect(() => {
    if (customer) {
      setName(customer.name || '')
      setPhone(customer.phone || '')
      setAddress(customer.address || '')
      setCity(customer.city || '')
      setImageUrl(customer.avatar_url || '')
    } else if (user) {
      setName(user.user_metadata?.full_name || '')
    }
  }, [customer, user])

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const file = e.target.files?.[0]
      if (!file || !user) return

      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        showToast('Image size should be less than 5MB', 'warning')
        return
      }

      setUploading(true)
      showToast('Compressing & uploading profile photo...', 'info')

      let publicUrl = ''

      // 1. Compress image to < 1MB (avatar max 500x500)
      const result = await compressImageWithStats(file, { maxWidth: 500, maxHeight: 500, maxSizeMB: 0.5 })
      const compressed = result.file

      // Attempt 1: Upload to Supabase Storage bucket 'rwash-images'
      try {
        const fileExt = compressed.type === 'image/png' ? 'png' : compressed.type === 'image/webp' ? 'webp' : 'jpg'
        const fileName = `avatars/${user.id}/${Date.now()}.${fileExt}`

        const { error: uploadError } = await supabase.storage
          .from('rwash-images')
          .upload(fileName, compressed, {
            contentType: compressed.type,
            upsert: false
          })

        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage
            .from('rwash-images')
            .getPublicUrl(fileName)
          publicUrl = publicUrlData?.publicUrl || ''
        }
      } catch (storageErr) {
        console.warn('Storage bucket upload notice:', storageErr)
      }

      // A base64 data-URL fallback would bloat the profile row and break the
      // column limits — surface the upload failure instead of silently storing
      // an unusable value.
      if (!publicUrl) {
        throw new Error('Photo storage is unavailable. Please try again later.')
      }

      if (publicUrl) {
        setImageUrl(publicUrl)

        const { error: profileError } = await supabase
          .from('profiles')
          .update({ avatar_url: publicUrl })
          .eq('id', user.id)
        if (profileError) throw profileError

        const { error: customerError } = await supabase
          .from('customers')
          .update({ avatar_url: publicUrl })
          .eq('profile_id', user.id)
        if (customerError) throw customerError

        await refreshProfile()
        showToast('Profile photo updated successfully!', 'success')
      }
    } catch (err: any) {
      console.error('Photo upload error:', err)
      showToast('Upload failed: ' + (err?.message || 'Unable to upload image'), 'error')
    } finally {
      setUploading(false)
    }
  }

  const handleDeletePhoto = async () => {
    if (!user) return
    try {
      setUploading(true)
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', user.id)
      if (profileError) throw profileError

      const { error: customerError } = await supabase
        .from('customers')
        .update({ avatar_url: null })
        .eq('profile_id', user.id)
      if (customerError) throw customerError

      setImageUrl('')
      await refreshProfile()
      showToast('Profile photo removed', 'info')
    } catch (err: any) {
      showToast('Failed to remove photo: ' + err.message, 'error')
    } finally {
      setUploading(false)
    }
  }

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    try {
      setSavingProfile(true)

      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          full_name: name.trim(),
          phone_number: phone.trim(),
          address: address.trim(),
          city: city.trim()
        })
        .eq('id', user.id)

      if (profileError) throw profileError

      if (customer) {
        // The customers update must not fail silently — a partial save must
        // not be reported as a success.
        const { error: customerError } = await supabase
          .from('customers')
          .update({
            name: name.trim(),
            phone: phone.trim(),
            address: address.trim(),
            city: city.trim()
          })
          .eq('id', customer.id)

        if (customerError) throw customerError
      }

      await refreshProfile()
      showToast('Profile details updated successfully!', 'success')
    } catch (err: any) {
      console.error('Profile save error:', err)
      showToast('Save failed: ' + err.message, 'error')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match', 'warning')
      return
    }

    if (newPassword.length < 6) {
      showToast('Password must be at least 6 characters long', 'warning')
      return
    }

    try {
      setChangingPassword(true)
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      })

      if (error) throw error

      showToast('Password updated successfully!', 'success')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err: any) {
      showToast('Password change failed: ' + err.message, 'error')
    } finally {
      setChangingPassword(false)
    }
  }

  return (
    <div className="space-y-6 text-left">
      <Reveal>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
            Account Profile
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[var(--theme-text2,#334155)]">
            Update your client information and account password.
          </p>
        </div>
      </Reveal>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {/* Photo card */}
        <Reveal as="article">
          <Card className="elev-sm flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="relative">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--theme-p,#1E293B)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]">
                {imageUrl ? (
                  <img src={imageUrl} alt="Profile" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-3xl font-black text-[var(--theme-text,#0F172A)]">
                    {name.substring(0, 2).toUpperCase() || 'CU'}
                  </span>
                )}
                {uploading && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50">
                    <Spinner size="small" color="white" />
                  </div>
                )}
              </div>
            </div>

            <label className="mt-4 flex cursor-pointer items-center justify-center rounded-xl border border-[var(--theme-border,#E2E8F0)] px-3.5 py-2 text-xs font-bold text-[var(--theme-text,#0F172A)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]">
              {uploading ? <LoadingCircle className="h-3.5 w-3.5" /> : <span>Upload Photo</span>}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
                disabled={uploading}
              />
            </label>

            {imageUrl && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 text-rose-600"
                onClick={handleDeletePhoto}
                disabled={uploading}
              >
                Remove Photo
              </Button>
            )}
          </Card>
        </Reveal>

        {/* Personal details */}
        <Reveal as="article" delay={0.06}>
          <Card className="elev-sm space-y-6 p-6 md:col-span-2">
            <h3 className={PANEL_TITLE + ' border-b border-[var(--theme-border,#E2E8F0)] pb-2'}>
              Personal Details
            </h3>

            <form onSubmit={handleProfileSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="profile-name">Full Name *</Label>
                  <Input
                    id="profile-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div>
                  <Label htmlFor="profile-phone">Contact Mobile *</Label>
                  <Input
                    id="profile-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 98765 43210"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="profile-email">Email Address (Read-only)</Label>
                <Input
                  id="profile-email"
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="cursor-not-allowed opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="profile-address">Residential Address</Label>
                  <Input
                    id="profile-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. 742 Evergreen Terrace"
                  />
                </div>

                <div>
                  <Label htmlFor="profile-city">City</Label>
                  <Input
                    id="profile-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Gurugram"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" isLoading={savingProfile}>
                  Save Profile Changes
                </Button>
              </div>
            </form>
          </Card>
        </Reveal>

        {/* Password */}
        <Reveal as="article" delay={0.12}>
          <Card className="elev-sm space-y-4 p-6 md:col-span-3">
            <h3 className={PANEL_TITLE + ' border-b border-[var(--theme-border,#E2E8F0)] pb-2'}>
              Security & Password
            </h3>

            <form
              onSubmit={handleChangePassword}
              className="grid grid-cols-1 items-end gap-4 md:grid-cols-3"
            >
              <div>
                <Label htmlFor="new-password">New Password</Label>
                <Input
                  id="new-password"
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters..."
                />
              </div>

              <div>
                <Label htmlFor="confirm-password">Confirm New Password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password..."
                />
              </div>

              <Button type="submit" isLoading={changingPassword} className="w-full">
                Update Password
              </Button>
            </form>
          </Card>
        </Reveal>
      </div>
    </div>
  )
}
