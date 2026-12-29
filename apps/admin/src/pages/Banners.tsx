import React, { useState, useEffect, useRef } from 'react'
import {
  RiAddLine,
  RiCloseLine,
  RiDeleteBin6Line,
  RiImageLine,
  RiLink,
  RiPencilLine,
  RiPriceTag3Line,
} from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { Select, SelectItem } from '@/components/base/select/select'
import { Switch } from '@/components/base/switch/switch'
import { Chip } from '@/components/base/badges/chip'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { ProgressBar } from '@/components/base/progress/progress'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Spinner, SkeletonLoader } from '../components/Spinner'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { compressImageWithStats } from '../utils/imageCompressor'
import { removeStorageImage } from '../utils/storage'

interface BannerItem {
  id: string;
  image_url: string;
  title: string | null;
  is_visible: boolean;
  coupon_code: string | null;
  redirect_url: string | null;
  created_at: string;
}

// Client-side pages available for redirect
const CLIENT_PAGES = [
  { label: 'Home', value: '/' },
  { label: 'Services', value: '/services' },
  { label: 'Book Now', value: '/book' },
  { label: 'About Us', value: '/about' },
  { label: 'Contact', value: '/contact' },
  { label: 'Packages (Dashboard)', value: '/dashboard/packages' },
  { label: 'Bookings (Dashboard)', value: '/dashboard/bookings' },
  { label: 'Subscriptions (Dashboard)', value: '/dashboard/subscriptions' },
  { label: 'Custom URL…', value: '__custom__' },
]

const UPLOAD_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const

const BANNER_ERROR_TEXT: Record<string, string> = {
  NOT_ALLOWED: 'Only office staff can do this.',
  BAD_AD: 'Banner details are not valid.',
  SAVE_FAILED: 'Failed to save banner. Please try again.',
  DELETE_FAILED: 'Failed to delete banner. Please try again.',
}

// Mutations edge function (admin-content) se — direct REST writes kuch
// browsers me ad-blocker rok deta hai (URL me banner match hota hai).
async function mutateBanner(body: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.functions.invoke('admin-content', { body })
  if (!error) return
  const answer = await (error as { context?: Response }).context?.json?.().catch(() => null)
  const code = (answer as { error?: string } | null)?.error ?? ''
  throw new Error(BANNER_ERROR_TEXT[code] ?? error.message)
}

export const Banners: React.FC = () => {
  const [banners, setBanners] = useState<BannerItem[]>([])
  const [loading, setLoading] = useState(true)
  const initialLoadDone = useRef(false)
  
  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [currentBanner, setCurrentBanner] = useState<BannerItem | null>(null)

  // Form states
  const [title, setTitle] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [isVisible, setIsVisible] = useState(true)
  const [couponCode, setCouponCode] = useState('')
  const [redirectPage, setRedirectPage] = useState('/')
  const [customUrl, setCustomUrl] = useState('')
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [bannerToDelete, setBannerToDelete] = useState<BannerItem | null>(null)

  const { showToast } = useToast()

  // Keep the admin form in sync with the public site allowlist so a saved
  // banner link is never silently ignored by the customer app.
  const BANNER_EXTERNAL_HOSTS = new Set([
    'rwash.com', 'www.rwash.com', 'rwash.in', 'www.rwash.in',
    'instagram.com', 'www.instagram.com', 'facebook.com', 'www.facebook.com',
    'youtube.com', 'www.youtube.com', 'wa.me', 'api.whatsapp.com',
    'twitter.com', 'x.com', 'maps.google.com', 'goo.gl',
  ])

  const getFinalRedirectUrl = () => {
    if (redirectPage === '__custom__') return customUrl.trim() || null
    return redirectPage || null
  }

  const isValidRedirect = (value: string) => {
    if (value.startsWith('/') && !value.startsWith('//')) return true
    try {
      const url = new URL(value)
      if (url.protocol !== 'https:') return false
      return BANNER_EXTERNAL_HOSTS.has(url.hostname.toLowerCase())
    } catch {
      return false
    }
  }

  const fetchBanners = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const { data, error } = await supabase
        .from('banners')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      setBanners((data as BannerItem[]) || [])
    } catch (err: any) {
      if (!silent) showToast('Failed to load banners: ' + err.message, 'error')
    } finally {
      setLoading(false)
      initialLoadDone.current = true
    }
  }

  useEffect(() => {
    fetchBanners()

    const channel = supabase
      .channel('banners-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'banners' }, () => {
        fetchBanners(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const handleFileUpload = async (file: File) => {
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      showToast('Unsupported format! Please upload JPG, PNG or WEBP.', 'warning')
      return
    }

    setUploadingFile(true)
    setUploadProgress(15)

    try {
      // 1. Client-side smart compression strictly under 1MB
      setUploadProgress(35)
      const result = await compressImageWithStats(file, { maxWidth: 1400, maxHeight: 800, maxSizeMB: 0.95 })
      const compressed = result.file
      setUploadProgress(65)

      let finalUrl = ''

      // 2. Primary: Upload to Supabase Storage (upsert: false avoids RLS UPDATE policy rejection)
      try {
        const fileExt = compressed.name.split('.').pop() || 'webp'
        const fileName = `banner_${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${fileExt}`
        const filePath = `banners/${fileName}`

        const { error: uploadError } = await supabase.storage
          .from('rwash-images')
          .upload(filePath, compressed, {
            contentType: compressed.type,
            cacheControl: '3600',
            upsert: false,
          })

        if (!uploadError) {
          const { data } = supabase.storage
            .from('rwash-images')
            .getPublicUrl(filePath)
          if (data?.publicUrl) {
            finalUrl = data.publicUrl
          }
        } else {
          console.warn('Storage bucket upload notice:', uploadError.message)
        }
      } catch (storageErr: any) {
        console.warn('Supabase storage notice:', storageErr)
      }

      // 3. 100% Fail-safe Fallback: If Storage has RLS restriction, fallback to compressed WebP Data URL
      if (!finalUrl) {
        finalUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = (err) => reject(err)
          reader.readAsDataURL(compressed)
        })
      }

      setImageUrl(finalUrl)
      setUploadProgress(100)
      showToast(`Banner ready! Compressed: ${result.originalFormatted} ➔ ${result.compressedFormatted} (${result.savingsPercent}% saved)`, 'success')
    } catch (err: any) {
      showToast('Upload error: ' + err.message, 'error')
      setUploadProgress(null)
    } finally {
      setUploadingFile(false)
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!imageUrl) {
      showToast('Image is required', 'warning')
      return
    }
    if (redirectPage === '__custom__' && customUrl.trim() && !isValidRedirect(customUrl.trim())) {
      showToast('Custom link must start with / or be an approved https link', 'warning')
      return
    }

    setSubmitting(true)
    const finalRedirect = getFinalRedirectUrl()
    const bannerData = {
      title: title.trim() || null,
      image_url: imageUrl,
      is_visible: isVisible,
      coupon_code: couponCode.trim().toUpperCase() || null,
      redirect_url: finalRedirect,
    }

    try {
      if (currentBanner) {
        await mutateBanner({ action: 'banner-update', id: currentBanner.id, banner: bannerData })
        showToast('Banner updated successfully', 'success')
      } else {
        await mutateBanner({ action: 'banner-create', banner: bannerData })
        showToast('Banner created successfully', 'success')
      }
      setIsFormOpen(false)
      fetchBanners()
    } catch (err: any) {
      showToast('Failed to save banner: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleVisibility = async (id: string, currentVal: boolean) => {
    try {
      await mutateBanner({ action: 'banner-update', id, banner: { is_visible: !currentVal } })

      setBanners((prev) =>
        prev.map((b) => (b.id === id ? { ...b, is_visible: !currentVal } : b))
      )
      showToast(`Banner visibility updated`, 'success')
    } catch (err: any) {
      showToast('Failed to update visibility: ' + err.message, 'error')
    }
  }

  const openAddModal = () => {
    setCurrentBanner(null)
    setTitle('')
    setImageUrl('')
    setIsVisible(true)
    setCouponCode('')
    setRedirectPage('/')
    setCustomUrl('')
    setUploadProgress(null)
    setIsFormOpen(true)
  }

  const openEditModal = (banner: BannerItem) => {
    setCurrentBanner(banner)
    setTitle(banner.title || '')
    setImageUrl(banner.image_url)
    setIsVisible(banner.is_visible)
    setCouponCode(banner.coupon_code || '')
    // Detect if redirect_url is a preset page or custom
    const existingUrl = banner.redirect_url || '/'
    const presetMatch = CLIENT_PAGES.find(p => p.value === existingUrl && p.value !== '__custom__')
    if (presetMatch) {
      setRedirectPage(existingUrl)
      setCustomUrl('')
    } else {
      setRedirectPage('__custom__')
      setCustomUrl(existingUrl === '/' ? '' : existingUrl)
    }
    setUploadProgress(null)
    setIsFormOpen(true)
  }

  const triggerDelete = (banner: BannerItem) => {
    setBannerToDelete(banner)
    setIsConfirmOpen(true)
  }

  const handleDelete = async () => {
    if (!bannerToDelete) return
    setSubmitting(true)
    try {
      await mutateBanner({ action: 'banner-delete', id: bannerToDelete.id })

      let storageError = false
      try {
        await removeStorageImage(bannerToDelete.image_url)
      } catch (stErr) {
        storageError = true
        console.warn('Banner image cleanup failed:', stErr)
      }

      if (storageError) {
        showToast('Banner deleted, but its image could not be removed from storage.', 'warning')
      } else {
        showToast('Banner and its image were permanently deleted.', 'success')
      }
      setIsConfirmOpen(false)
      setBannerToDelete(null)
      fetchBanners()
    } catch (err: any) {
      showToast('Failed to delete banner: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const visibleCount = banners.filter((b) => b.is_visible).length

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between animate-fade-in">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Marketing</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Banners</h1>
          <p className="mt-1 text-body-regular text-text-secondary">
            {banners.length} banners · {visibleCount} live — coupon codes and click redirects included.
          </p>
        </div>
        <Button leadingIcon={RiAddLine} onClick={openAddModal}>Add Banner</Button>
      </div>

      {loading ? (
        <div
          className="rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-xs"
          aria-busy="true"
        >
          <SkeletonLoader rows={3} />
        </div>
      ) : banners.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default py-16 text-center shadow-xs">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-border-button-default bg-background-secondary-default text-foreground-icon-tertiary">
            <RiImageLine className="size-7" aria-hidden />
          </div>
          <h3 className="text-title-3-semibold text-text-primary">No Banners Found</h3>
          <p className="mx-auto mt-1 max-w-xs text-body-2-regular text-text-tertiary">
            Upload banners to highlight promotions, coupons or page links.
          </p>
          <Button leadingIcon={RiAddLine} onClick={openAddModal} className="mt-4">Add your first banner</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {banners.map((banner) => (
            <div
              key={banner.id}
              className="flex flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-xs transition-shadow hover:shadow-md"
            >
              <div className="relative aspect-video w-full overflow-hidden bg-background-secondary-default">
                <img
                  src={banner.image_url}
                  alt={banner.title || 'Banner'}
                  className={cx(
                    'size-full object-cover transition-all duration-300',
                    !banner.is_visible && 'opacity-40 blur-[1px]',
                  )}
                />
                <Chip
                  variant="caption"
                  color={banner.is_visible ? 'lime' : 'neutral'}
                  className="absolute start-4 top-4"
                >
                  {banner.is_visible ? 'Live' : 'Band'}
                </Chip>
              </div>

              <div className="flex flex-col gap-2 bg-background-primary-default p-4">
                {/* Title + meta */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="truncate text-body-medium font-semibold text-text-primary">
                      {banner.title || 'Banner Image'}
                    </h4>
                    <p className="mt-0.5 text-caption-1-regular text-text-tertiary">
                      Added {new Date(banner.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button variant="secondary" size="small" onClick={() => toggleVisibility(banner.id, banner.is_visible)}>
                      {banner.is_visible ? 'Disable' : 'Activate'}
                    </Button>
                    <IconButton
                      icon={RiPencilLine}
                      size="small"
                      aria-label={`Edit ${banner.title || 'banner'}`}
                      onClick={() => openEditModal(banner)}
                    />
                    <IconButton
                      icon={RiDeleteBin6Line}
                      size="small"
                      aria-label={`Delete ${banner.title || 'banner'}`}
                      onClick={() => triggerDelete(banner)}
                      className="text-text-error-primary"
                    />
                  </div>
                </div>

                {/* Coupon + Redirect info */}
                <div className="mt-1 flex flex-wrap gap-2">
                  {banner.coupon_code && (
                    <Chip variant="caption" color="orange" className="max-w-full gap-1">
                      <RiPriceTag3Line className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{banner.coupon_code}</span>
                    </Chip>
                  )}
                  {banner.redirect_url && (
                    <Chip variant="caption" color="blue" className="max-w-full gap-1">
                      <RiLink className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{banner.redirect_url}</span>
                    </Chip>
                  )}
                  {!banner.coupon_code && !banner.redirect_url && (
                    <span className="text-caption-1-regular italic text-text-tertiary">No coupon or redirect set</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload/Edit Modal */}
      <Modal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} title={currentBanner ? 'Edit Banner' : 'Add Banner'} size="lg">
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          {/* Size Guide */}
          <div className="flex flex-col gap-1.5 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
            <div className="flex items-center gap-2 text-body-2-semibold uppercase tracking-wide text-text-secondary">
              <span>Recommended banner size:</span>
            </div>
            <p className="text-body-2-regular text-text-secondary">
              • <strong>1920 × 1080 px</strong> or <strong>1600 × 900 px</strong> (16:9 Aspect Ratio)
            </p>
          </div>

          {/* Title */}
          <Input
            label="Banner Title (optional)"
            value={title}
            onChange={setTitle}
            placeholder="e.g. Monsoon Special Offer"
          />

          {/* Image Upload */}
          <div className="flex flex-col gap-3">
            <p className="text-body-medium text-text-primary">Banner Image File * (1920 × 1080 px recommended)</p>
            <FileUpload
              allowedExtensions={UPLOAD_EXTENSIONS}
              maxBytes={50 * 1024 * 1024}
              onUploadComplete={handleFileUpload}
            />
            {uploadingFile && <Spinner size="small" />}

            {uploadProgress !== null && (
              <ProgressBar label="Compressing & uploading" value={uploadProgress} size="sm" />
            )}

            {imageUrl && (
              <div className="relative flex h-32 w-full items-center justify-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default">
                <img src={imageUrl} alt="Banner Preview" className="size-full object-cover" />
                <IconButton
                  icon={RiCloseLine}
                  size="small"
                  aria-label="Delete image"
                  onClick={() => setImageUrl('')}
                  className="absolute end-2 top-2 bg-background-primary-default"
                />
              </div>
            )}
          </div>

          {/* Coupon Code */}
          <div className="flex flex-col gap-1">
            <Input
              label="Coupon Code (optional)"
              value={couponCode}
              onChange={(value) => setCouponCode(value.toUpperCase())}
              placeholder="e.g. WASH20, MONSOON50"
              maxLength={20}
              inputClassName="font-mono uppercase"
            />
            <p className="text-caption-1-regular text-text-tertiary">Will be shown on the banner card on client screen.</p>
          </div>

          {/* Redirect Page */}
          <div className="flex flex-col gap-2">
            <Select
              label="On-click redirect page (optional)"
              selectedKey={redirectPage}
              onSelectionChange={(key) => setRedirectPage(String(key ?? '/'))}
              className="w-full"
              triggerClassName="w-full"
            >
              {CLIENT_PAGES.map((page) => (
                <SelectItem
                  id={page.value}
                  key={page.value}
                  textValue={`${page.label} ${page.value !== '__custom__' ? `(${page.value})` : ''}`}
                >
                  {page.label} {page.value !== '__custom__' ? `(${page.value})` : ''}
                </SelectItem>
              ))}
            </Select>
            {redirectPage === '__custom__' && (
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Custom redirect URL"
                  leadingIcon={RiLink}
                  value={customUrl}
                  onChange={setCustomUrl}
                  placeholder="https://example.com or /custom-path"
                  className="flex-1"
                />
              </div>
            )}
            <p className="text-caption-1-regular text-text-tertiary">Clicking the banner will navigate to this page.</p>
          </div>

          {/* Visibility */}
          <Switch isSelected={isVisible} onChange={setIsVisible}>
            Publish immediately (Active on client screen)
          </Switch>

          <div className="flex justify-end gap-3 border-t border-separator-border pt-3">
            <Button variant="secondary" onClick={() => setIsFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting || uploadingFile}>
              {submitting ? 'Saving...' : 'Save Banner'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Delete Banner?"
        message={`Are you sure you want to delete this promotional banner?`}
        onConfirm={handleDelete}
        onCancel={() => {
          setIsConfirmOpen(false)
          setBannerToDelete(null)
        }}
        isLoading={submitting}
      />
    </div>
  )
}
