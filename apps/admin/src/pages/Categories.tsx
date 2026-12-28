import React, { useState, useEffect } from 'react'
import { RiAddLine, RiCloseLine, RiDeleteBin6Line, RiPencilLine, RiPriceTag3Line } from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { Textarea } from '@/components/base/textarea/textarea'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { ProgressBar } from '@/components/base/progress/progress'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Spinner, SkeletonLoader } from '../components/Spinner'
import { compressImageWithStats } from '../utils/imageCompressor'
import { removeStorageImage, storagePathFromUrl } from '../utils/storage'

interface Category {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  image_url: string | null;
  created_at: string;
}

const DEFAULT_COLOR = '#6366f1'
const UPLOAD_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const
const BUCKET = 'rwash-images'

export const Categories: React.FC = () => {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [currentCategory, setCurrentCategory] = useState<Category | null>(null)
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)

  // Form states
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [imageUrl, setImageUrl] = useState('')

  const { showToast } = useToast()

  const PRESET_COLORS = [
    '#10b981', '#3b82f6', '#8b5cf6', '#f59e0b',
    '#ef4444', '#ec4899', '#14b8a6', '#f97316',
    '#64748b', '#0ea5e9', '#84cc16', '#a855f7',
  ]

  const fetchCategories = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('service_categories')
        .select('*')
        .order('name', { ascending: true })
      if (error) throw error
      setCategories((data as Category[]) || [])
    } catch (err: any) {
      showToast('Failed to load categories: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchCategories()
    const channel = supabase
      .channel('categories-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_categories' }, fetchCategories)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const openAddModal = () => {
    setCurrentCategory(null)
    setName('')
    setDescription('')
    setColor(DEFAULT_COLOR)
    setImageUrl('')
    setUploadProgress(null)
    setIsFormOpen(true)
  }

  const openEditModal = (cat: Category) => {
    setCurrentCategory(cat)
    setName(cat.name)
    setDescription(cat.description || '')
    setColor(cat.color || DEFAULT_COLOR)
    setImageUrl(cat.image_url || '')
    setUploadProgress(null)
    setIsFormOpen(true)
  }

  /** Discard a newly uploaded file that never got saved with the category. */
  const closeFormModal = () => {
    if (imageUrl && imageUrl !== (currentCategory?.image_url || '')) {
      removeStorageImage(imageUrl).catch(() => { /* orphan cleanup is best effort */ })
    }
    setIsFormOpen(false)
  }

  const handleFileUpload = async (file: File) => {
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      showToast('Unsupported format! Please upload JPG, PNG or WEBP.', 'warning')
      return
    }

    setUploadingFile(true)
    setUploadProgress(20)

    try {
      const result = await compressImageWithStats(file, { maxWidth: 1200, maxHeight: 1200, maxSizeMB: 0.85 })
      const compressed = result.file
      setUploadProgress(60)

      const fileExt = compressed.name.split('.').pop() || 'webp'
      const filePath = `categories/cat_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(filePath, compressed, {
          contentType: compressed.type,
          cacheControl: '3600',
          upsert: false,
        })
      if (uploadError) throw uploadError

      const { data } = supabase.storage.from(BUCKET).getPublicUrl(filePath)
      if (!data?.publicUrl) throw new Error('Could not resolve the public image URL.')

      // A second upload before saving would otherwise orphan the first file.
      const previous = imageUrl
      setImageUrl(data.publicUrl)
      if (previous && previous !== (currentCategory?.image_url || '')) {
        removeStorageImage(previous).catch(() => { /* best-effort cleanup */ })
      }
      setUploadProgress(100)
      showToast(
        `Image ready! Compressed: ${result.originalFormatted} ➔ ${result.compressedFormatted} (${result.savingsPercent}% saved)`,
        'success',
      )
    } catch (err: any) {
      setUploadProgress(null)
      showToast('Image upload failed: ' + err.message, 'error')
    } finally {
      setUploadingFile(false)
    }
  }

  const removeImage = async () => {
    const url = imageUrl
    setImageUrl('')
    setUploadProgress(null)
    // Only delete files that live in our bucket; external URLs are just detached.
    if (storagePathFromUrl(url)) {
      try {
        await removeStorageImage(url)
      } catch (err: any) {
        showToast('Could not delete the stored image: ' + err.message, 'warning')
      }
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      showToast('Category name is required', 'warning')
      return
    }
    setSubmitting(true)
    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      color,
      image_url: imageUrl || null,
    }
    try {
      if (currentCategory) {
        const { error } = await supabase
          .from('service_categories')
          .update(payload)
          .eq('id', currentCategory.id)
        if (error) throw error
        // The old cover (if it was replaced or cleared) is no longer referenced.
        const previous = currentCategory.image_url || ''
        if (previous && previous !== (imageUrl || '')) {
          removeStorageImage(previous).catch(() => { /* best-effort cleanup */ })
        }
        showToast('Category updated successfully', 'success')
      } else {
        const { error } = await supabase
          .from('service_categories')
          .insert([payload])
        if (error) throw error
        showToast('Category added successfully', 'success')
      }
      setIsFormOpen(false)
      fetchCategories()
    } catch (err: any) {
      // Never leave an uploaded file behind when the row could not be saved.
      if (imageUrl && imageUrl !== (currentCategory?.image_url || '')) {
        removeStorageImage(imageUrl).catch(() => { /* best-effort cleanup */ })
        setImageUrl(currentCategory?.image_url || '')
      }
      showToast('Error saving category: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const triggerDelete = (cat: Category) => {
    setCategoryToDelete(cat)
    setIsConfirmOpen(true)
  }

  const handleDelete = async () => {
    if (!categoryToDelete) return
    setSubmitting(true)
    try {
      const { error } = await supabase
        .from('service_categories')
        .delete()
        .eq('id', categoryToDelete.id)
      if (error) throw error
      showToast('Category deleted!', 'success')
      // Drop the orphaned cover image from storage as well.
      removeStorageImage(categoryToDelete.image_url).catch(() => { /* best-effort cleanup */ })
      setIsConfirmOpen(false)
      setCategoryToDelete(null)
      fetchCategories()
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
          <h1 className="text-title-1-semibold text-text-primary">Service Categories</h1>
          <p className="text-body-2-regular text-text-secondary">
            Manage service categories used in the catalog & client filters.
          </p>
        </div>
        <Button leadingIcon={RiAddLine} onClick={openAddModal}>Add Category</Button>
      </div>

      {/* Categories Grid */}
      {loading ? (
        <div
          className="rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-xs"
          aria-busy="true"
        >
          <SkeletonLoader rows={4} />
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default py-16 text-center shadow-xs">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-border-button-default bg-background-secondary-default text-foreground-icon-tertiary">
            <RiPriceTag3Line className="size-7" aria-hidden />
          </div>
          <h3 className="text-title-3-semibold text-text-primary">No Categories Yet</h3>
          <p className="mx-auto mt-1 max-w-xs text-body-2-regular text-text-tertiary">
            Add categories to organize services in the catalog.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex items-start gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-xs transition-shadow hover:shadow-md"
            >
              {/* Cover image, or the category colour as a fallback */}
              {cat.image_url ? (
                <img
                  src={cat.image_url}
                  alt=""
                  className="size-11 shrink-0 rounded-2lg border border-border-button-default object-cover"
                />
              ) : (
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-2lg shadow-xs"
                  style={{ backgroundColor: `${cat.color || DEFAULT_COLOR}22`, border: `2px solid ${cat.color || DEFAULT_COLOR}33` }}
                >
                  <RiPriceTag3Line className="size-5" style={{ color: cat.color || DEFAULT_COLOR }} aria-hidden />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: cat.color || DEFAULT_COLOR }}
                  />
                  <h3 className="truncate text-body-medium text-text-primary">{cat.name}</h3>
                </div>
                <p className="mt-1 line-clamp-2 text-body-2-regular text-text-tertiary">
                  {cat.description || 'No description'}
                </p>
                <p className="mt-2 text-caption-1-semibold uppercase tracking-wide text-text-tertiary">
                  Added {new Date(cat.created_at).toLocaleDateString()}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <IconButton
                  icon={RiPencilLine}
                  size="small"
                  aria-label={`Edit ${cat.name}`}
                  onClick={() => openEditModal(cat)}
                />
                <IconButton
                  icon={RiDeleteBin6Line}
                  size="small"
                  aria-label={`Delete ${cat.name}`}
                  onClick={() => triggerDelete(cat)}
                  className="text-text-error-primary"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={closeFormModal}
        title={currentCategory ? 'Edit Category' : 'Add New Category'}
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          {/* Name */}
          <Input
            label="Category Name"
            isRequired
            value={name}
            onChange={setName}
            placeholder="e.g. Premium, Basic, Add-on…"
          />

          {/* Description */}
          <Textarea
            label="Description (optional)"
            rows={2}
            value={description}
            onChange={setDescription}
            placeholder="Short description of this category…"
            resize="none"
          />

          {/* Color Picker */}
          <div className="flex flex-col gap-2">
            <p className="text-body-medium text-text-primary">Label Color</p>
            <div className="flex flex-wrap gap-2 rounded-2xl border border-border-button-default bg-background-secondary-default p-3">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  title={c}
                  aria-label={`Use color ${c}`}
                  aria-pressed={color === c}
                  className={cx(
                    'size-8 rounded-full border-2 outline-none transition-all hover:scale-105 focus-visible:ring-2 focus-visible:ring-border-focus-ring',
                    color === c ? 'scale-110 border-border-button-active shadow-md' : 'border-transparent',
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
              {/* Custom color input */}
              <label
                className="flex size-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border-button-default transition-colors hover:border-border-button-hover"
                title="Custom color"
                style={{ backgroundColor: !PRESET_COLORS.includes(color) ? color : 'transparent' }}
              >
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="absolute size-0 opacity-0"
                />
                {PRESET_COLORS.includes(color) && (
                  <span className="text-caption-1-semibold text-text-tertiary">+</span>
                )}
              </label>
            </div>
            <div className="flex items-center gap-2">
              <div className="size-4 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-body-2-regular text-text-secondary">{color}</span>
            </div>
          </div>

          {/* Cover image */}
          <div className="flex flex-col gap-3">
            <p className="text-body-medium text-text-primary">Cover Image (JPEG, PNG, WEBP)</p>
            <FileUpload
              allowedExtensions={UPLOAD_EXTENSIONS}
              maxBytes={50 * 1024 * 1024}
              onUploadComplete={handleFileUpload}
            />
            {uploadingFile && <Spinner size="small" />}

            {uploadProgress !== null && (
              <ProgressBar
                label="Compressing & uploading image"
                value={uploadProgress}
                size="sm"
              />
            )}

            {imageUrl && (
              <div className="relative flex h-40 w-full items-center justify-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default">
                <img
                  src={imageUrl}
                  alt="Category cover preview"
                  className="size-full object-cover"
                />
                <IconButton
                  icon={RiCloseLine}
                  size="small"
                  aria-label="Remove category image"
                  onClick={removeImage}
                  className="absolute end-2 top-2 bg-background-primary-default"
                />
              </div>
            )}
            <p className="text-caption-1-regular text-text-tertiary">
              This image is shown on the client website and app wherever the category appears.
            </p>
          </div>

          <div className="flex justify-end gap-3 border-t border-separator-border pt-3">
            <Button variant="secondary" onClick={closeFormModal}>Cancel</Button>
            <Button type="submit" disabled={submitting || uploadingFile}>
              {submitting ? <><Spinner size="small" /> Saving...</> : (currentCategory ? 'Update Category' : 'Add Category')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Delete Category?"
        message={`Are you sure you want to delete "${categoryToDelete?.name}"? Services using this category will become uncategorized.`}
        onConfirm={handleDelete}
        onCancel={() => { setIsConfirmOpen(false); setCategoryToDelete(null) }}
        isLoading={submitting}
      />
    </div>
  )
}
