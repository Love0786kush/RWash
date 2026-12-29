import React, { useState, useEffect } from 'react'
import { RiAddLine, RiDeleteBin6Line, RiMegaphoneLine, RiPencilLine } from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Spinner } from '../components/Spinner'
import { storagePathFromUrl } from '../utils/storage'

type AdType = 'image' | 'video'
type Placement = 'popup' | 'home' | 'services' | 'banner'

interface Ad {
  id: string
  title: string
  type: AdType
  image_url: string | null
  video_url: string | null
  provider: 'supabase' | 'cloudflare'
  link_url: string | null
  placement: Placement
  is_active: boolean
  sort_order: number
  created_at: string
}

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'm4v'] as const
const MAX_VIDEO_BYTES = 50 * 1024 * 1024
const TYPE_LABELS: Record<AdType, string> = { image: 'Image Ad', video: 'Video Ad' }
const PLACEMENT_LABELS: Record<Placement, string> = {
  popup: 'Popup',
  home: 'Home Section',
  services: 'Service Cards',
  banner: 'Banner Section',
}

const AD_ERROR_TEXT: Record<string, string> = {
  NOT_ALLOWED: 'Only office staff can do this.',
  BAD_AD: 'Ad details are not valid.',
  SAVE_FAILED: 'Failed to save ad. Please try again.',
  DELETE_FAILED: 'Failed to delete ad. Please try again.',
}

// Mutations edge function (admin-content) se: direct REST /ads writes kuch
// browser ad-blockers rok dete hain (URL me "ads" match hota hai).
async function mutateAd(body: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.functions.invoke('admin-content', { body })
  if (!error) return
  const answer = await (error as { context?: Response }).context?.json?.().catch(() => null)
  const code = (answer as { error?: string } | null)?.error ?? ''
  throw new Error(AD_ERROR_TEXT[code] ?? error.message)
}

export const Ads: React.FC = () => {
  const [ads, setAds] = useState<Ad[]>([])
  const [loading, setLoading] = useState(true)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [currentAd, setCurrentAd] = useState<Ad | null>(null)
  const [adToDelete, setAdToDelete] = useState<Ad | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Form states
  const [title, setTitle] = useState('')
  const [type, setType] = useState<AdType>('image')
  const [placement, setPlacement] = useState<Placement>('popup')
  const [imageUrl, setImageUrl] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [cloudflareUrl, setCloudflareUrl] = useState('')
  const [linkUrl, setLinkUrl] = useState('')

  const { showToast } = useToast()

  const fetchAds = async () => {
    setLoading(true)
    try {
      // Partner branch ke generated types me ads table abhi nahi hai.
      const { data, error } = await (supabase as any)
        .from('ads')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
      if (error) throw error
      setAds((data as Ad[]) || [])
    } catch (err: any) {
      showToast('Failed to load ads: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAds()
    const channel = supabase
      .channel('ads-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ads' }, fetchAds)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const resetForm = () => {
    setTitle('')
    setType('image')
    setPlacement('popup')
    setImageUrl('')
    setVideoUrl('')
    setCloudflareUrl('')
    setLinkUrl('')
  }

  const openAddModal = () => {
    setCurrentAd(null)
    resetForm()
    setIsFormOpen(true)
  }

  const openEditModal = (ad: Ad) => {
    setCurrentAd(ad)
    setTitle(ad.title)
    setType(ad.type)
    setPlacement(ad.placement)
    setImageUrl(ad.image_url || '')
    setVideoUrl(ad.provider === 'supabase' ? (ad.video_url || '') : '')
    setCloudflareUrl(ad.provider === 'cloudflare' ? (ad.video_url || '') : '')
    setLinkUrl(ad.link_url || '')
    setIsFormOpen(true)
  }

  const removeStoredFile = async (url: string | null, bucket: string) => {
    const path = storagePathFromUrl(url, bucket)
    if (!path) return
    await supabase.storage.from(bucket).remove([path])
  }

  const handleImageUpload = async (file: File) => {
    if (!file) return
    setUploadingFile(true)
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
      const filePath = `ads/img_${Date.now()}.${ext}`
      const { error } = await supabase.storage
        .from('rwash-images')
        .upload(filePath, file, { contentType: file.type, cacheControl: '3600', upsert: false })
      if (error) throw error
      const { data } = supabase.storage.from('rwash-images').getPublicUrl(filePath)
      setImageUrl(data.publicUrl)
      showToast('Image upload ho gaya! Ab Save dabao.', 'success')
    } catch (err: any) {
      showToast('Image upload failed: ' + err.message, 'error')
    } finally {
      setUploadingFile(false)
    }
  }

  const handleVideoUpload = async (file: File) => {
    if (!file) return
    setUploadingFile(true)
    try {
      const ext = (file.name.split('.').pop() || 'mp4').toLowerCase()
      const filePath = `ads/ad_${Date.now()}.${ext}`
      const { error } = await supabase.storage
        .from('rwash-videos')
        .upload(filePath, file, { contentType: file.type || 'video/mp4', cacheControl: '3600', upsert: false })
      if (error) throw error
      const { data } = supabase.storage.from('rwash-videos').getPublicUrl(filePath)
      setVideoUrl(data.publicUrl)
      setCloudflareUrl('')
      showToast('Video upload ho gaya! Ab Save dabao.', 'success')
    } catch (err: any) {
      showToast('Video upload failed: ' + err.message, 'error')
    } finally {
      setUploadingFile(false)
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cf = cloudflareUrl.trim()
    if (!title.trim()) {
      showToast('Ad title is required', 'warning')
      return
    }
    if (type === 'image' && !imageUrl.trim()) {
      showToast('Pehle image upload karo', 'warning')
      return
    }
    if (type === 'video' && !cf && !videoUrl.trim()) {
      showToast('Video upload karo ya Cloudflare link paste karo', 'warning')
      return
    }
    setSubmitting(true)
    const payload = {
      title: title.trim(),
      type,
      image_url: type === 'image' ? imageUrl.trim() : null,
      video_url: type === 'video' ? (cf || videoUrl.trim()) : null,
      provider: type === 'video' && cf ? ('cloudflare' as const) : ('supabase' as const),
      link_url: linkUrl.trim() || null,
      placement,
      is_active: currentAd ? currentAd.is_active : true,
      sort_order: currentAd ? currentAd.sort_order : ads.length,
      updated_at: new Date().toISOString(),
    }
    try {
      if (currentAd) {
        await mutateAd({ action: 'update', id: currentAd.id, ad: payload })
        showToast('Ad updated successfully', 'success')
      } else {
        await mutateAd({ action: 'create', ad: payload })
        showToast('Ad live! Website par dikhega.', 'success')
      }
      setIsFormOpen(false)
      fetchAds()
    } catch (err: any) {
      showToast('Error saving ad: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleActive = async (ad: Ad) => {
    setBusyId(ad.id)
    try {
      await mutateAd({ action: 'update', id: ad.id, ad: { is_active: !ad.is_active } })
      showToast(ad.is_active ? 'Ad band kar diya' : 'Ad live kar diya', 'success')
      fetchAds()
    } catch (err: any) {
      showToast('Failed: ' + err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const triggerDelete = (ad: Ad) => {
    setAdToDelete(ad)
    setIsConfirmOpen(true)
  }

  const handleDelete = async () => {
    if (!adToDelete) return
    setSubmitting(true)
    try {
      await mutateAd({ action: 'delete', id: adToDelete.id })
      if (adToDelete.type === 'image') {
        removeStoredFile(adToDelete.image_url, 'rwash-images').catch(() => { /* best effort */ })
      } else if (adToDelete.provider === 'supabase') {
        removeStoredFile(adToDelete.video_url, 'rwash-videos').catch(() => { /* best effort */ })
      }
      showToast('Ad deleted!', 'success')
      setIsConfirmOpen(false)
      setAdToDelete(null)
      fetchAds()
    } catch (err: any) {
      showToast('Failed to delete: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const previewVideo = cloudflareUrl.trim() || videoUrl.trim()

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between animate-fade-in">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">Ads</h1>
          <p className="text-body-2-regular text-text-secondary">
            Popup, home aur service cards wale image/video ads — sab yahan se manage hoga.
          </p>
        </div>
        <Button leadingIcon={RiAddLine} onClick={openAddModal}>Add Ad</Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="large" />
        </div>
      ) : ads.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-10 text-center">
          <RiMegaphoneLine className="size-10 text-text-tertiary" aria-hidden />
          <p className="text-body-medium text-text-primary">Abhi koi ad nahi hai</p>
          <p className="max-w-md text-body-2-regular text-text-secondary">
            Image ya video ad banao — popup me, home section me, ya service cards ke beech dikhega.
          </p>
          <Button leadingIcon={RiAddLine} onClick={openAddModal}>Add your first ad</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ads.map((ad) => (
            <div
              key={ad.id}
              className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs transition-shadow hover:shadow-md"
            >
              <div className="relative aspect-video w-full overflow-hidden rounded-2lg bg-background-secondary-default">
                {ad.type === 'image' && ad.image_url ? (
                  <img src={ad.image_url} alt={ad.title} className="size-full object-cover" />
                ) : ad.provider === 'cloudflare' && ad.video_url ? (
                  <iframe
                    src={ad.video_url}
                    title={ad.title}
                    className="size-full"
                    allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                ) : ad.video_url ? (
                  <video src={ad.video_url} controls muted playsInline preload="metadata" className="size-full object-cover" />
                ) : (
                  <div className="grid size-full place-items-center">
                    <RiMegaphoneLine className="size-8 text-text-tertiary" aria-hidden />
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-body-medium text-text-primary">{ad.title}</h3>
                  <span
                    className={cx(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-button-default px-2.5 py-1 text-caption-1-semibold',
                      ad.is_active ? 'text-text-primary' : 'text-text-tertiary',
                    )}
                  >
                    <span className={cx('size-2 rounded-full', ad.is_active ? 'bg-accent-500' : 'bg-text-tertiary')} aria-hidden />
                    {ad.is_active ? 'Live' : 'Band'}
                  </span>
                </div>
                <p className="truncate text-caption-1-regular text-text-tertiary">
                  {TYPE_LABELS[ad.type]} · {PLACEMENT_LABELS[ad.placement]} · {new Date(ad.created_at).toLocaleDateString()}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="secondary"
                    disabled={busyId === ad.id}
                    onClick={() => toggleActive(ad)}
                  >
                    {ad.is_active ? 'Band karo' : 'Live karo'}
                  </Button>
                  <span className="flex-1" />
                  <IconButton icon={RiPencilLine} size="small" aria-label={`Edit ${ad.title}`} onClick={() => openEditModal(ad)} />
                  <IconButton icon={RiDeleteBin6Line} size="small" aria-label={`Delete ${ad.title}`} onClick={() => triggerDelete(ad)} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={currentAd ? 'Edit Ad' : 'Add New Ad'}
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <Input
            label="Ad Title"
            isRequired
            value={title}
            onChange={setTitle}
            placeholder="e.g. Diwali Car Wash Offer - 20% OFF"
          />

          {/* Type */}
          <div className="flex flex-col gap-2">
            <p className="text-body-medium text-text-primary">Ad type</p>
            <div className="flex gap-2">
              <Button type="button" variant={type === 'image' ? 'primary' : 'secondary'} onClick={() => setType('image')}>
                Image Ad
              </Button>
              <Button type="button" variant={type === 'video' ? 'primary' : 'secondary'} onClick={() => setType('video')}>
                Video Ad
              </Button>
            </div>
          </div>

          {/* Placement */}
          <div className="flex flex-col gap-2">
            <p className="text-body-medium text-text-primary">Kahan dikhega?</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PLACEMENT_LABELS) as Placement[]).map((p) => (
                <Button
                  key={p}
                  type="button"
                  variant={placement === p ? 'primary' : 'secondary'}
                  onClick={() => setPlacement(p)}
                >
                  {PLACEMENT_LABELS[p]}
                </Button>
              ))}
            </div>
            <p className="text-caption-1-regular text-text-tertiary">
              Popup = website khulne par popup · Home Section = home par ad cards · Service Cards = services ke beech me ad card.
            </p>
          </div>

          {/* Media */}
          {type === 'image' ? (
            <div className="flex flex-col gap-3">
              <p className="text-body-medium text-text-primary">Ad image upload karo (JPG/PNG/WEBP)</p>
              <FileUpload
                allowedExtensions={IMAGE_EXTENSIONS}
                maxBytes={10 * 1024 * 1024}
                onUploadComplete={handleImageUpload}
              />
              {uploadingFile && (
                <div className="flex items-center gap-2">
                  <Spinner size="small" />
                  <span className="text-body-2-regular text-text-secondary">Upload ho raha hai…</span>
                </div>
              )}
              {imageUrl && (
                <div className="relative aspect-video w-full overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default">
                  <img src={imageUrl} alt="Ad preview" className="size-full object-cover" />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-body-medium text-text-primary">Video file upload karo (MP4/MOV/WEBM, max 50MB)</p>
              <FileUpload
                allowedExtensions={VIDEO_EXTENSIONS}
                maxBytes={MAX_VIDEO_BYTES}
                onUploadComplete={handleVideoUpload}
              />
              {uploadingFile && (
                <div className="flex items-center gap-2">
                  <Spinner size="small" />
                  <span className="text-body-2-regular text-text-secondary">Upload ho raha hai…</span>
                </div>
              )}
              <Input
                label="Ya Cloudflare Stream link paste karo (optional)"
                value={cloudflareUrl}
                onChange={setCloudflareUrl}
                placeholder="https://customer-xxxx.cloudflarestream.com/<id>/iframe"
              />
              {previewVideo && (
                <div className="relative aspect-video w-full overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default">
                  {cloudflareUrl.trim() ? (
                    <iframe
                      src={previewVideo}
                      title="Ad preview"
                      className="size-full"
                      allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video src={previewVideo} controls muted playsInline preload="metadata" className="size-full object-cover" />
                  )}
                </div>
              )}
            </div>
          )}

          <Input
            label="Ad link (optional — click par kahan jaye?)"
            value={linkUrl}
            onChange={setLinkUrl}
            placeholder="/services ya https://…"
          />

          <div className="flex justify-end gap-3 border-t border-separator-border pt-3">
            <Button variant="secondary" onClick={() => setIsFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting || uploadingFile}>
              {submitting ? <><Spinner size="small" /> Saving...</> : (currentAd ? 'Update Ad' : 'Add Ad')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Delete Ad?"
        message={`"${adToDelete?.title}" delete ho jayega aur website/app me dikhna band ho jayega.`}
        onConfirm={handleDelete}
        onCancel={() => { setIsConfirmOpen(false); setAdToDelete(null) }}
        isLoading={submitting}
      />
    </div>
  )
}
