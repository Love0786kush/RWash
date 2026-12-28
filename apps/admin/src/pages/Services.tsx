import React, { useState, useEffect, useRef } from 'react'
import {
  RiBox3Line,
  RiCloseLine,
  RiDeleteBin6Line,
  RiPencilLine,
} from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { Textarea } from '@/components/base/textarea/textarea'
import { Select, SelectItem } from '@/components/base/select/select'
import { SearchField } from '@/components/base/search-field/search-field'
import { Chip } from '@/components/base/badges/chip'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { ProgressBar } from '@/components/base/progress/progress'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Spinner, SkeletonLoader } from '../components/Spinner'
import { compressImageWithStats } from '../utils/imageCompressor'
import { removeStorageImage } from '../utils/storage'
import { calculateServiceOffer, type DiscountType } from '../utils/servicePrice'

interface ServiceItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  offer_price: number | null;
  discount_percent: number;
  discount_amount?: number | null;
  category: string | null;
  image_url: string | null;
  gallery_images?: string[] | null;
  created_at: string;
}

const UPLOAD_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const

export const Services: React.FC = () => {
  const [services, setServices] = useState<ServiceItem[]>([])
  const [loading, setLoading] = useState(true)
  const initialLoadDone = useRef(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')

  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [currentService, setCurrentService] = useState<ServiceItem | null>(null)
  
  // Form states
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [discountPercent, setDiscountPercent] = useState('0')
  const [discountType, setDiscountType] = useState<DiscountType>('percent')
  const [category, setCategory] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [galleryImages, setGalleryImages] = useState<string[]>([])
  const [removedGallery, setRemovedGallery] = useState<string[]>([])
  const [features, setFeatures] = useState('')
  
  // Upload States
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [galleryProgress, setGalleryProgress] = useState<number | null>(null)
  const [uploadingFile, setUploadingFile] = useState(false)
  const [galleryUploading, setGalleryUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [serviceToDelete, setServiceToDelete] = useState<ServiceItem | null>(null)

  // Categories from DB
  const [dbCategories, setDbCategories] = useState<string[]>([])

  const { showToast } = useToast()
  // 'All' + DB categories for filter display
  const categories = ['All', ...dbCategories]

  const fetchDbCategories = async () => {
    try {
      const { data } = await supabase
        .from('service_categories')
        .select('name')
        .order('name', { ascending: true })
      if (data) {
        const names = data.map((c: any) => c.name)
        setDbCategories(names)
        // Set default selected category for form if not set
        setCategory((prev) => prev || (names[0] || ''))
      }
    } catch (err) {
      console.error('Category fetch error:', err)
    }
  }

  const fetchServices = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const { data, error } = await supabase
        .from('services')
        .select('*')
        .order('name', { ascending: true })
      
      if (error) throw error
      setServices((data as ServiceItem[]) || [])
    } catch (err: any) {
      if (!silent) showToast('Failed to load services: ' + err.message, 'error')
    } finally {
      setLoading(false)
      initialLoadDone.current = true
    }
  }

  useEffect(() => {
    fetchServices()
    fetchDbCategories()

    const channel = supabase
      .channel('services-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'services' }, () => {
        fetchServices(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_categories' }, () => {
        fetchDbCategories()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const openAddModal = () => {
    setCurrentService(null)
    setName('')
    setDescription('')
    setPrice('')
    setDiscountPercent('0')
    setDiscountType('percent')
    setCategory(dbCategories[0] || '')
    setImageUrl('')
    setGalleryImages([])
    setRemovedGallery([])
    setFeatures('')
    setUploadProgress(null)
    setGalleryProgress(null)
    setIsFormOpen(true)
  }

  const openEditModal = (service: any) => {
    setCurrentService(service)
    setName(service.name)
    setDescription(service.description || '')
    setPrice(service.price.toString())
    if (Number(service.discount_amount) > 0) {
      setDiscountType('flat')
      setDiscountPercent(String(Number(service.discount_amount)))
    } else {
      setDiscountType('percent')
      setDiscountPercent((service.discount_percent || 0).toString())
    }
    setCategory(service.category || 'Basic')
    setImageUrl(service.image_url || '')
    setGalleryImages(Array.isArray(service.gallery_images) ? service.gallery_images.slice(0, 6) : [])
    setRemovedGallery([])
    setFeatures(service.features || '')
    setUploadProgress(null)
    setGalleryProgress(null)
    setIsFormOpen(true)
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
      // 1. Compress image client-side strictly under 1MB
      setUploadProgress(30)
      const result = await compressImageWithStats(file, { maxWidth: 1000, maxHeight: 1000, maxSizeMB: 0.85 })
      const compressed = result.file
      setUploadProgress(60)

      let finalUrl = ''

      // 2. Upload to Supabase Storage (upsert: false avoids RLS UPDATE policy rejection)
      try {
        const fileExt = compressed.name.split('.').pop() || 'webp'
        const fileName = `serv_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`
        const filePath = `services/${fileName}`

        const { error: uploadError } = await supabase.storage
          .from('rwash-images')
          .upload(filePath, compressed, { 
            contentType: compressed.type,
            cacheControl: '3600', 
            upsert: false 
          })

        if (!uploadError) {
          const { data } = supabase.storage.from('rwash-images').getPublicUrl(filePath)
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
      showToast(`Image ready! Compressed: ${result.originalFormatted} ➔ ${result.compressedFormatted} (${result.savingsPercent}% saved)`, 'success')
    } catch (err: any) {
      showToast('Upload error: ' + err.message, 'error')
      setUploadProgress(null)
    } finally {
      setUploadingFile(false)
    }
  }

  const removeServiceImage = () => {
    setImageUrl('')
    setUploadProgress(null)
    showToast('Image removed from draft. Save to apply.', 'info')
  }

  // Gallery images: compressed like the cover, stored under services/gallery/.
  // No base64 fallback — a failed storage upload is surfaced, never embedded.
  const handleGalleryFile = async (file: File) => {
    if (!file) return
    if (galleryImages.length >= 6) {
      showToast('Gallery is full (max 6 images). Remove one first.', 'warning')
      return
    }
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      showToast('Unsupported format! Please upload JPG, PNG or WEBP.', 'warning')
      return
    }

    setGalleryUploading(true)
    setGalleryProgress(25)
    try {
      const result = await compressImageWithStats(file, { maxWidth: 1200, maxHeight: 1200, maxSizeMB: 0.85 })
      const compressed = result.file
      setGalleryProgress(60)

      const fileExt = compressed.name.split('.').pop() || 'webp'
      const filePath = `services/gallery/gal_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`
      const { error: uploadError } = await supabase.storage
        .from('rwash-images')
        .upload(filePath, compressed, { contentType: compressed.type, cacheControl: '3600', upsert: false })
      if (uploadError) throw uploadError

      const { data } = supabase.storage.from('rwash-images').getPublicUrl(filePath)
      if (!data?.publicUrl) throw new Error('Could not create public image URL.')
      setGalleryImages((prev) => [...prev, data.publicUrl].slice(0, 6))
      setGalleryProgress(100)
      showToast(`Gallery image ready! Compressed: ${result.originalFormatted} ➔ ${result.compressedFormatted} (${result.savingsPercent}% saved)`, 'success')
    } catch (err: any) {
      showToast('Gallery upload failed: ' + (err?.message || 'Please try again.'), 'error')
      setGalleryProgress(null)
    } finally {
      setGalleryUploading(false)
    }
  }

  const removeGalleryImage = (url: string) => {
    setGalleryImages((prev) => prev.filter((u) => u !== url))
    setRemovedGallery((prev) => (prev.includes(url) ? prev : [...prev, url]))
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const regularPrice = Number(price)
    const enteredDiscount = Number(discountPercent)

    if (!name.trim() || !price || !Number.isFinite(regularPrice) || regularPrice < 0) {
      showToast('Enter a service name and a valid regular price', 'warning')
      return
    }
    if (discountType === 'percent') {
      if (!Number.isInteger(enteredDiscount) || enteredDiscount < 0 || enteredDiscount > 100) {
        showToast('Discount must be a whole number between 0 and 100', 'warning')
        return
      }
    } else if (!Number.isFinite(enteredDiscount) || enteredDiscount < 0) {
      showToast('Flat discount must be 0 or more rupees', 'warning')
      return
    }

    const pricing = calculateServiceOffer(regularPrice, enteredDiscount, discountType)
    setSubmitting(true)
    const serviceData: any = {
      name: name.trim(),
      description: description || null,
      price: regularPrice,
      discount_percent: discountType === 'percent' ? pricing.discountPercent : 0,
      discount_amount: pricing.discountAmount,
      offer_price: pricing.badgeLabel ? pricing.offerPrice : null,
      category,
      image_url: imageUrl || null,
      gallery_images: galleryImages.slice(0, 6),
      duration: 30, // Default duration in minutes to satisfy database constraint
    }

    if (features) {
      serviceData.features = features
    }

    try {
      if (currentService) {
        let { error } = await supabase
          .from('services')
          .update(serviceData)
          .eq('id', currentService.id)

        // Automatic fallback if 'features'/'gallery_images'/'discount_amount' columns are missing
        if (error && (error.message?.includes('features') || error.message?.includes('gallery_images') || error.message?.includes('discount_amount'))) {
          delete serviceData.features
          delete serviceData.gallery_images
          delete serviceData.discount_amount
          const retryRes = await supabase
            .from('services')
            .update(serviceData)
            .eq('id', currentService.id)
          error = retryRes.error
        }

        if (error) throw error
        showToast('Service updated successfully', 'success')
      } else {
        let { error } = await supabase
          .from('services')
          .insert([serviceData])

        // Automatic fallback if 'features'/'gallery_images'/'discount_amount' columns are missing
        if (error && (error.message?.includes('features') || error.message?.includes('gallery_images') || error.message?.includes('discount_amount'))) {
          delete serviceData.features
          delete serviceData.gallery_images
          delete serviceData.discount_amount
          const retryRes = await supabase
            .from('services')
            .insert([serviceData])
          error = retryRes.error
        }

        if (error) throw error
        showToast('Service added successfully', 'success')
      }
      // Removed gallery files are deleted from storage only after a clean save.
      for (const url of removedGallery) {
        try { await removeStorageImage(url) } catch { /* best effort */ }
      }
      setIsFormOpen(false)
      fetchServices()
    } catch (err: any) {
      showToast('Error saving service: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const triggerDelete = (service: ServiceItem) => {
    setServiceToDelete(service)
    setIsConfirmOpen(true)
  }

  const handleDelete = async () => {
    if (!serviceToDelete) return
    setSubmitting(true)
    try {
      // 1. Hard delete row from Supabase database with .select() verification
      const { data, error } = await supabase
        .from('services')
        .delete()
        .eq('id', serviceToDelete.id)
        .select()

      if (error) throw error

      if (!data || data.length === 0) {
        const { error: retryError } = await supabase
          .from('services')
          .delete()
          .match({ id: serviceToDelete.id })
        
        if (retryError) throw retryError
      }

      // 2. Hard delete image from storage if present
      let storageError = false
      try {
        await removeStorageImage(serviceToDelete.image_url)
      } catch (stErr) {
        storageError = true
        console.warn('Service image cleanup failed:', stErr)
      }

      if (storageError) {
        showToast('Service deleted, but its image could not be removed from storage.', 'warning')
      } else {
        showToast('Service permanently deleted from database & storage!', 'success')
      }
      setIsConfirmOpen(false)
      setServiceToDelete(null)
      fetchServices()
    } catch (err: any) {
      showToast('Failed to delete service: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const filteredServices = services.filter((s) => {
    const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (s.description && s.description.toLowerCase().includes(searchTerm.toLowerCase()))
    const matchesCategory = selectedCategory === 'All' || s.category === selectedCategory
    return matchesSearch && matchesCategory
  })

  const pricePreview = calculateServiceOffer(Number(price), Number(discountPercent), discountType)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between animate-fade-in">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">Services Catalog</h1>
          <p className="text-body-2-regular text-text-secondary">Manage details and pricing of car wash offerings.</p>
        </div>
        <Button onClick={openAddModal}>Add Service</Button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs md:flex-row md:items-center md:justify-between">
        <SearchField
          aria-label="Search service name"
          placeholder="Search service name..."
          value={searchTerm}
          onChange={setSearchTerm}
          shape="rounded"
          className="flex-1"
        />

        <div className="flex gap-1.5 overflow-x-auto pb-2 scrollbar-none md:pb-0">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              aria-pressed={selectedCategory === cat}
              className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <Chip
                variant="caption"
                color="neutral"
                className={cx(
                  'transition-colors',
                  selectedCategory === cat && 'bg-accent-100 text-accent-800',
                )}
              >
                {cat}
              </Chip>
            </button>
          ))}
        </div>
      </div>

      {/* Services List Content */}
      {loading ? (
        <div
          className="rounded-3xl border border-border-button-default bg-background-primary-default p-8 shadow-xs"
          aria-busy="true"
        >
          <SkeletonLoader rows={4} />
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default py-16 text-center shadow-xs">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-border-button-default bg-background-secondary-default text-foreground-icon-tertiary">
            <RiBox3Line className="size-7" aria-hidden />
          </div>
          <h3 className="text-title-3-semibold text-text-primary">No Services</h3>
          <p className="mx-auto mt-1 max-w-xs text-body-2-regular text-text-tertiary">Create catalog items to populate records.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredServices.map((service) => {
            const pricing = calculateServiceOffer(
              Number(service.price),
              Number(service.discount_amount) > 0
                ? Number(service.discount_amount)
                : Number(service.discount_percent || 0),
              Number(service.discount_amount) > 0 ? 'flat' : 'percent',
            )

            return (
              <div
                key={service.id}
                className="flex flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="relative flex h-44 items-center justify-center overflow-hidden border-b border-separator-border bg-background-secondary-default">
                  {service.image_url ? (
                    <img
                      src={service.image_url}
                      alt={service.name}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-foreground-icon-tertiary">
                      <RiBox3Line className="size-10" aria-hidden />
                      <span className="text-caption-1-semibold uppercase">No Image</span>
                    </div>
                  )}
                  <Chip variant="caption" color="soft" className="absolute start-3 top-3">
                    {service.category || 'Basic'}
                  </Chip>
                  {pricing.badgeLabel && (
                    <Chip variant="caption" color="rose" className="absolute end-3 top-3">
                      {pricing.badgeLabel}
                    </Chip>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div className="flex flex-col gap-1">
                    <h3 className="truncate text-title-3-semibold text-text-primary">{service.name}</h3>
                    <p className="line-clamp-2 h-9 text-body-2-regular text-text-secondary">
                      {service.description || 'No description provided.'}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-3 border-t border-separator-border pt-4">
                    <div className="flex min-w-0 flex-col">
                      {pricing.savings > 0 && (
                        <span className="text-caption-1-regular text-text-tertiary line-through">
                          ₹{Number(service.price).toFixed(0)}
                        </span>
                      )}
                      <span className="text-title-1-semibold tabular-nums text-accent-600">
                        ₹{pricing.offerPrice}
                      </span>
                    </div>

                    <div className="flex shrink-0 gap-1.5">
                      <IconButton
                        icon={RiPencilLine}
                        size="small"
                        aria-label={`Edit ${service.name}`}
                        onClick={() => openEditModal(service)}
                      />
                      <IconButton
                        icon={RiDeleteBin6Line}
                        size="small"
                        aria-label={`Delete ${service.name}`}
                        onClick={() => triggerDelete(service)}
                        className="text-text-error-primary"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={currentService ? 'Edit Service' : 'Add New Service'}
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              className="md:col-span-2"
              label="Service Name"
              isRequired
              value={name}
              onChange={setName}
              placeholder="e.g. Deluxe Wash"
            />

            <Input
              label="Regular Price (₹)"
              type="number"
              min="0"
              step="1"
              isRequired
              value={price}
              onChange={setPrice}
              placeholder="e.g. 599"
            />

            <div className="flex flex-col gap-2">
              <Input
                label={discountType === 'percent' ? 'Discount (%)' : 'Discount (₹ OFF)'}
                type="number"
                min="0"
                max={discountType === 'percent' ? '100' : undefined}
                step="1"
                value={discountPercent}
                onChange={setDiscountPercent}
                placeholder="0"
              />
              <div className="flex items-center gap-1.5" role="group" aria-label="Discount type">
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  aria-pressed={discountType === 'percent'}
                  className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  <Chip variant="caption" color="neutral" className={cx(discountType === 'percent' && 'bg-accent-100 text-accent-800')}>
                    % OFF
                  </Chip>
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('flat')}
                  aria-pressed={discountType === 'flat'}
                  className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  <Chip variant="caption" color="neutral" className={cx(discountType === 'flat' && 'bg-accent-100 text-accent-800')}>
                    ₹ OFF
                  </Chip>
                </button>
                <span className="text-caption-1-regular text-text-tertiary">
                  {discountType === 'percent' ? 'Percent off regular price' : 'Flat rupees off regular price'}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1 md:col-span-2">
              {dbCategories.length > 0 ? (
                <Select
                  label="Category"
                  selectedKey={category || undefined}
                  onSelectionChange={(key) => setCategory(String(key ?? ''))}
                  className="w-full"
                  triggerClassName="w-full"
                >
                  {dbCategories.map((cat) => (
                    <SelectItem id={cat} key={cat} textValue={cat}>{cat}</SelectItem>
                  ))}
                </Select>
              ) : (
                <Input
                  label="Category"
                  value={category}
                  onChange={setCategory}
                  placeholder="e.g. Basic, Premium…"
                />
              )}
              <p className="text-caption-1-regular text-text-tertiary">Manage categories from the Categories page in the sidebar.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-caption-1-semibold uppercase text-text-tertiary">Customer price</span>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-title-2-semibold tabular-nums text-text-primary">₹{pricePreview.offerPrice}</span>
                {pricePreview.savings > 0 && (
                  <span className="text-body-2-regular text-text-tertiary line-through">₹{Number(price || 0).toFixed(0)}</span>
                )}
              </div>
            </div>
            {pricePreview.savings > 0 ? (
              <Chip variant="caption" color="lime">
                {pricePreview.badgeLabel} · Save ₹{pricePreview.savings}
              </Chip>
            ) : (
              <span className="text-caption-1-regular text-text-tertiary">No catalogue discount</span>
            )}
          </div>

          <Textarea
            label="Description"
            rows={3}
            value={description}
            onChange={setDescription}
            placeholder="Provide detail overview..."
          />

          <Textarea
            label="Detailing Features (One per line - Press Enter for next)"
            rows={3}
            value={features}
            onChange={setFeatures}
            placeholder={'e.g.\nHand washed with eco shampoo\nInterior vacuumed\nTire shine applied'}
          />

          {/* Image Upload with Compression & Progress Bar */}
          <div className="flex flex-col gap-3">
            <p className="text-body-medium text-text-primary">Service Image (JPEG, PNG, WEBP)</p>
            <FileUpload
              allowedExtensions={UPLOAD_EXTENSIONS}
              maxBytes={50 * 1024 * 1024}
              onUploadComplete={handleFileUpload}
            />
            {uploadingFile && <Spinner size="small" />}

            {/* Progress Bar Indicator */}
            {uploadProgress !== null && (
              <ProgressBar
                label="Compressing & uploading image"
                value={uploadProgress}
                size="sm"
              />
            )}

            {/* Preview with Replace/Delete Option */}
            {imageUrl && (
              <div className="relative flex h-36 w-full items-center justify-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default">
                <img
                  src={imageUrl}
                  alt="Service Preview"
                  className="size-full object-cover"
                />
                <IconButton
                  icon={RiCloseLine}
                  size="small"
                  aria-label="Delete image"
                  onClick={removeServiceImage}
                  className="absolute end-2 top-2 bg-background-primary-default"
                />
              </div>
            )}
          </div>

          {/* Gallery Images — up to 6 compressed uploads for the detail page */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="text-body-medium text-text-primary">Gallery Images (JPEG, PNG, WEBP)</p>
              <span className="text-caption-1-regular text-text-tertiary">{galleryImages.length}/6</span>
            </div>
            <p className="text-caption-1-regular text-text-tertiary">
              Upload 3 to 6 photos of the actual work. Images are compressed automatically before upload.
            </p>
            {galleryImages.length < 6 && (
              <FileUpload
                allowedExtensions={UPLOAD_EXTENSIONS}
                maxBytes={50 * 1024 * 1024}
                onUploadComplete={handleGalleryFile}
              />
            )}
            {galleryUploading && <Spinner size="small" />}
            {galleryProgress !== null && (
              <ProgressBar
                label="Compressing & uploading gallery image"
                value={galleryProgress}
                size="sm"
              />
            )}
            {galleryImages.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {galleryImages.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default"
                  >
                    <img src={url} alt={`Gallery ${idx + 1}`} className="size-full object-cover" />
                    <IconButton
                      icon={RiCloseLine}
                      size="small"
                      aria-label={`Remove gallery image ${idx + 1}`}
                      onClick={() => removeGalleryImage(url)}
                      className="absolute end-1.5 top-1.5 bg-background-primary-default"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 border-t border-separator-border pt-3">
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => setIsFormOpen(false)}>Cancel</Button>
            <Button
              type="submit"
              disabled={submitting || uploadingFile || galleryUploading}
              aria-busy={submitting}
              aria-label={submitting ? 'Saving service' : undefined}
            >
              {submitting ? <Spinner size="small" /> : 'Save Service'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Delete Service?"
        message={`Are you sure you want to delete the service "${serviceToDelete?.name}"?`}
        onConfirm={handleDelete}
        onCancel={() => {
          setIsConfirmOpen(false)
          setServiceToDelete(null)
        }}
        isLoading={submitting}
      />
    </div>
  )
}
