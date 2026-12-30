import React, { useState, useEffect } from 'react'
import { RiAddLine, RiBrushLine, RiDeleteBin6Line, RiPencilLine } from '@remixicon/react'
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

type LogoKind = 'default' | 'festive' | 'gold'

interface Logo {
  id: string
  name: string
  image_url: string
  kind: LogoKind
  is_active: boolean
  sort_order: number
  created_at: string
}

const UPLOAD_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'svg'] as const
const KIND_LABELS: Record<LogoKind, string> = {
  default: 'Default Logo',
  festive: 'Festive Logo',
  gold: 'Gold (Subscription) Logo',
}

export const Logos: React.FC = () => {
  const [logos, setLogos] = useState<Logo[]>([])
  const [loading, setLoading] = useState(true)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [currentLogo, setCurrentLogo] = useState<Logo | null>(null)
  const [logoToDelete, setLogoToDelete] = useState<Logo | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Form states
  const [name, setName] = useState('')
  const [kind, setKind] = useState<LogoKind>('default')
  const [imageUrl, setImageUrl] = useState('')

  const { showToast } = useToast()

  const fetchLogos = async () => {
    setLoading(true)
    try {
      const { data, error } = await (supabase as any)
        .from('logos')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
      if (error) throw error
      setLogos((data as Logo[]) || [])
    } catch (err: any) {
      showToast('Failed to load logos: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchLogos()
    const channel = supabase
      .channel('logos-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logos' }, fetchLogos)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openAddModal = () => {
    setCurrentLogo(null)
    setName('')
    setKind('default')
    setImageUrl('')
    setIsFormOpen(true)
  }

  const openEditModal = (logo: Logo) => {
    setCurrentLogo(logo)
    setName(logo.name)
    setKind(logo.kind)
    setImageUrl(logo.image_url)
    setIsFormOpen(true)
  }

  const handleFileUpload = async (file: File) => {
    if (!file) return
    setUploadingFile(true)
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase()
      const filePath = `logos/logo_${Date.now()}.${ext}`
      const { error } = await supabase.storage
        .from('rwash-images')
        .upload(filePath, file, { contentType: file.type, cacheControl: '3600', upsert: false })
      if (error) throw error
      const { data } = supabase.storage.from('rwash-images').getPublicUrl(filePath)
      setImageUrl(data.publicUrl)
      showToast('Logo uploaded! Now press Save.', 'success')
    } catch (err: any) {
      showToast('Logo upload failed: ' + err.message, 'error')
    } finally {
      setUploadingFile(false)
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      showToast('Logo ka naam likho', 'warning')
      return
    }
    if (!imageUrl.trim()) {
      showToast('Upload a logo image first', 'warning')
      return
    }
    setSubmitting(true)
    const payload = {
      name: name.trim(),
      image_url: imageUrl.trim(),
      kind,
      is_active: currentLogo ? currentLogo.is_active : true,
      sort_order: currentLogo ? currentLogo.sort_order : logos.length,
      updated_at: new Date().toISOString(),
    }
    try {
      if (currentLogo) {
        const { error } = await (supabase as any).from('logos').update(payload).eq('id', currentLogo.id)
        if (error) throw error
        showToast('Logo updated! It will change live on the website.', 'success')
      } else {
        const { error } = await (supabase as any).from('logos').insert([payload])
        if (error) throw error
        showToast('Logo added! It will change live on the website.', 'success')
      }
      setIsFormOpen(false)
      fetchLogos()
    } catch (err: any) {
      showToast('Error saving logo: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleActive = async (logo: Logo) => {
    setBusyId(logo.id)
    try {
      if (!logo.is_active) {
        // Live karne par wahi ek logo header me dikhega — baaki sab band
        // (Gold alag hai, wo subscription page ke liye rehta hai).
        if (logo.kind === 'gold') {
          await (supabase as any)
            .from('logos')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq('kind', 'gold')
            .neq('id', logo.id)
        } else {
          await (supabase as any)
            .from('logos')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .neq('kind', 'gold')
            .neq('id', logo.id)
        }
      }
      const { error } = await (supabase as any)
        .from('logos')
        .update({ is_active: !logo.is_active, updated_at: new Date().toISOString() })
        .eq('id', logo.id)
      if (error) throw error
      showToast(
        logo.is_active ? 'Logo disabled — removed from the website' : 'Logo is now live! It will show in the website header.',
        'success',
      )
      fetchLogos()
    } catch (err: any) {
      showToast('Failed: ' + err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!logoToDelete) return
    setSubmitting(true)
    try {
      const { error } = await (supabase as any).from('logos').delete().eq('id', logoToDelete.id)
      if (error) error && showToast('Failed to delete: ' + error.message, 'error')
      if (!error) {
        const path = storagePathFromUrl(logoToDelete.image_url, 'rwash-images')
        if (path) {
          supabase.storage.from('rwash-images').remove([path]).catch(() => { /* best effort */ })
        }
        showToast('Logo deleted!', 'success')
      }
      setIsConfirmOpen(false)
      setLogoToDelete(null)
      if (!error) fetchLogos()
    } catch (err: any) {
      showToast('Failed to delete: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between animate-fade-in">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">Logos</h1>
          <p className="text-body-2-regular text-text-secondary">
            The logo you set Live is the one shown in the website header (only one logo is live at a time).
            The Gold logo shows on the subscription page. Change it here and it updates on the website instantly.
          </p>
        </div>
        <Button leadingIcon={RiAddLine} onClick={openAddModal}>Add Logo</Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="large" />
        </div>
      ) : logos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-10 text-center">
          <RiBrushLine className="size-10 text-text-tertiary" aria-hidden />
          <p className="text-body-medium text-text-primary">No logos yet</p>
          <p className="max-w-md text-body-2-regular text-text-secondary">
            Click "Add Logo", upload a logo and pick its type — Default, Festive or Gold.
          </p>
          <Button leadingIcon={RiAddLine} onClick={openAddModal}>Add your first logo</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {logos.map((logo) => (
            <div
              key={logo.id}
              className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs transition-shadow hover:shadow-md"
            >
              <div className="grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default p-4">
                <img src={logo.image_url} alt={logo.name} className="max-h-full w-auto object-contain" />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-body-medium text-text-primary">{logo.name}</h3>
                  <span
                    className={cx(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-button-default px-2.5 py-1 text-caption-1-semibold',
                      logo.is_active ? 'text-text-primary' : 'text-text-tertiary',
                    )}
                  >
                    <span className={cx('size-2 rounded-full bg-accent-500', !logo.is_active && 'opacity-40')} aria-hidden />
                    {logo.is_active ? 'Live' : 'Band'}
                  </span>
                </div>
                <p className="truncate text-caption-1-regular text-text-tertiary">
                  {KIND_LABELS[logo.kind]} · {new Date(logo.created_at).toLocaleDateString()}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="secondary"
                    disabled={busyId === logo.id}
                    onClick={() => toggleActive(logo)}
                  >
                    {logo.is_active ? 'Disable' : 'Activate'}
                  </Button>
                  <span className="flex-1" />
                  <IconButton icon={RiPencilLine} size="small" aria-label={`Edit ${logo.name}`} onClick={() => openEditModal(logo)} />
                  <IconButton icon={RiDeleteBin6Line} size="small" aria-label={`Delete ${logo.name}`} onClick={() => { setLogoToDelete(logo); setIsConfirmOpen(true) }} />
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
        title={currentLogo ? 'Edit Logo' : 'Add New Logo'}
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <Input
            label="Logo Name"
            isRequired
            value={name}
            onChange={setName}
            placeholder="e.g. Diwali Logo, RWash Gold…"
          />

          <div className="flex flex-col gap-2">
            <p className="text-body-medium text-text-primary">Logo type</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(KIND_LABELS) as LogoKind[]).map((k) => (
                <Button
                  key={k}
                  type="button"
                  variant={kind === k ? 'primary' : 'secondary'}
                  onClick={() => setKind(k)}
                >
                  {KIND_LABELS[k]}
                </Button>
              ))}
            </div>
            <p className="text-caption-1-regular text-text-tertiary">
              The one set Live among Default + Festive shows in the header. The Gold logo shows on the subscription page.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-body-medium text-text-primary">Upload logo image (PNG/JPG/WEBP/SVG)</p>
            <FileUpload
              allowedExtensions={UPLOAD_EXTENSIONS}
              maxBytes={10 * 1024 * 1024}
              onUploadComplete={handleFileUpload}
            />
            {uploadingFile && (
              <div className="flex items-center gap-2">
                <Spinner size="small" />
                <span className="text-body-2-regular text-text-secondary">Uploading…</span>
              </div>
            )}
            {imageUrl && (
              <div className="grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default p-4">
                <img src={imageUrl} alt="Logo preview" className="max-h-full w-auto object-contain" />
              </div>
            )}
            {currentLogo && !imageUrl && (
              <p className="text-caption-1-regular text-text-tertiary">The current logo stays until you upload a new one.</p>
            )}
          </div>

          <div className="flex justify-end gap-3 border-t border-separator-border pt-3">
            <Button variant="secondary" onClick={() => setIsFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting || uploadingFile}>
              {submitting ? <><Spinner size="small" /> Saving...</> : (currentLogo ? 'Update Logo' : 'Add Logo')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Delete Logo?"
        message={`"${logoToDelete?.name}" will be deleted and removed from the website.`}
        onConfirm={handleDelete}
        onCancel={() => { setIsConfirmOpen(false); setLogoToDelete(null) }}
        isLoading={submitting}
      />
    </div>
  )
}
