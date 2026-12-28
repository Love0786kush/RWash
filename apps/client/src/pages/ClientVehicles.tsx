// Garage — the customer's registered vehicles.
//
// Cards use the shared kit, the form uses the shared Input/Select primitives,
// and every action is text-only (no icons in buttons) with a spinner-only
// loading state.

import React, { useEffect, useState } from 'react'
import { Car, Image as ImageIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import { SkeletonLoader } from '../components/Spinner'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { compressImageWithStats } from '../utils/imageCompressor'
import type { Vehicle } from '../types'
import { Button, LoadingCircle } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Input, Label } from '../components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'

const BODY_TYPES = ['Sedan', 'SUV', 'Truck', 'Hatchback', 'Van'] as const

export const ClientVehicles: React.FC = () => {
  const { user } = useClientAuth()
  const { showToast } = useToast()
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [loading, setLoading] = useState(true)

  // Modal / Form state
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [currentVehicle, setCurrentVehicle] = useState<Vehicle | null>(null)
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [vehicleType, setVehicleType] = useState('Sedan')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [color, setColor] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Confirm delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchVehicles = async () => {
    if (!user) return
    try {
      setLoading(true)

      const { data: custData } = await supabase
        .from('customers')
        .select('id')
        .or(`profile_id.eq.${user.id},id.eq.${user.id}${user.phone ? `,phone.eq.${user.phone}` : ''}`)
        .maybeSingle()

      if (!custData) {
        setVehicles([])
        return
      }

      const { data, error } = await supabase
        .from('vehicles')
        .select('*')
        .eq('customer_id', custData.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      setVehicles((data as Vehicle[]) || [])
    } catch (err: any) {
      console.error('Fetch vehicles error:', err)
      showToast('Error loading vehicles: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchVehicles()
  }, [user])

  const openAddModal = () => {
    setCurrentVehicle(null)
    setBrand('')
    setModel('')
    setVehicleType('Sedan')
    setVehicleNumber('')
    setColor('')
    setImageUrl('')
    setIsFormOpen(true)
  }

  const openEditModal = (v: Vehicle) => {
    setCurrentVehicle(v)
    setBrand(v.brand)
    setModel(v.model)
    setVehicleType(v.vehicle_type || 'Sedan')
    setVehicleNumber(v.vehicle_number)
    setColor(v.color)
    setImageUrl(v.image_url || '')
    setIsFormOpen(true)
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const file = e.target.files?.[0]
      if (!file) return

      if (file.size > 5 * 1024 * 1024) {
        showToast('Image size should be less than 5MB', 'warning')
        return
      }

      setUploading(true)
      showToast('Compressing & uploading vehicle image...', 'info')

      let publicUrl = ''

      // 1. Compress vehicle image strictly < 1MB
      const result = await compressImageWithStats(file, { maxWidth: 1000, maxHeight: 1000, maxSizeMB: 0.85 })
      const compressed = result.file

      // Attempt 1: Upload to Supabase Storage bucket 'rwash-images'
      try {
        const fileExt = compressed.type === 'image/png' ? 'png' : compressed.type === 'image/webp' ? 'webp' : 'jpg'
        if (!user?.id) throw new Error('Please sign in again to upload photos')
        const filePath = `vehicles/${user.id}/${Date.now()}.${fileExt}`

        const { error: uploadError } = await supabase.storage
          .from('rwash-images')
          .upload(filePath, compressed, {
            contentType: compressed.type,
            upsert: false
          })

        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage
            .from('rwash-images')
            .getPublicUrl(filePath)
          publicUrl = publicUrlData?.publicUrl || ''
        }
      } catch (storageErr) {
        console.warn('Storage bucket upload notice:', storageErr)
      }

      // Attempt 2: Fallback to Base64 Data URL if storage bucket is missing
      if (!publicUrl) {
        publicUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = (err) => reject(err)
          reader.readAsDataURL(compressed)
        })
      }

      if (publicUrl) {
        setImageUrl(publicUrl)
        showToast('Vehicle image uploaded successfully!', 'success')
      }
    } catch (err: any) {
      console.error('Image upload error:', err)
      showToast('Upload failed: ' + (err?.message || 'Unable to upload image'), 'error')
    } finally {
      setUploading(false)
    }
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    try {
      setSubmitting(true)

      const { data: custData } = await supabase
        .from('customers')
        .select('id')
        .or(`profile_id.eq.${user.id},id.eq.${user.id}${user.phone ? `,phone.eq.${user.phone}` : ''}`)
        .maybeSingle()

      if (!custData) {
        showToast('Customer record not found. Please log in again.', 'error')
        return
      }

      const payload = {
        customer_id: custData.id,
        brand: brand.trim(),
        model: model.trim(),
        vehicle_type: vehicleType,
        vehicle_number: vehicleNumber.trim().toUpperCase(),
        color: color.trim(),
        image_url: imageUrl.trim() || null
      }

      if (currentVehicle) {
        const { error } = await supabase
          .from('vehicles')
          .update(payload)
          .eq('id', currentVehicle.id)

        if (error) throw error
        showToast('Vehicle updated successfully!', 'success')
      } else {
        const { error } = await supabase
          .from('vehicles')
          .insert(payload)

        if (error) throw error
        showToast('Vehicle added successfully!', 'success')
      }

      setIsFormOpen(false)
      fetchVehicles()
    } catch (err: any) {
      showToast('Save failed: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const triggerDelete = (v: Vehicle) => {
    setDeleteTarget(v)
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    try {
      setDeleting(true)
      const { error } = await supabase
        .from('vehicles')
        .delete()
        .eq('id', deleteTarget.id)

      if (error) throw error
      showToast('Vehicle removed from garage', 'info')
      setDeleteTarget(null)
      fetchVehicles()
    } catch (err: any) {
      showToast('Failed to delete: ' + err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  const bodyPresets: Record<string, string> = {
    Sedan: 'https://images.unsplash.com/photo-1555215695-3004980ad54e?auto=format&fit=crop&w=600&q=80',
    SUV: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=600&q=80',
    Truck: 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?auto=format&fit=crop&w=600&q=80',
    Hatchback: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?auto=format&fit=crop&w=600&q=80',
    Motorcycle: 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=600&q=80'
  }

  return (
    <div className="space-y-6 text-left">
      <Reveal>
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
              My Garage
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[var(--theme-text2,#334155)]">
              Manage the cars registered to your profile.
            </p>
          </div>
          <Button onClick={openAddModal}>Add Vehicle</Button>
        </div>
      </Reveal>

      {loading ? (
        <Card className="elev-sm p-6">
          <SkeletonLoader rows={3} />
        </Card>
      ) : vehicles.length === 0 ? (
        <Card className="elev-sm py-16 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] text-[var(--theme-p,#1E293B)]">
            <Car className="h-6 w-6" />
          </span>
          <h3 className="text-sm font-bold text-[var(--theme-text,#0F172A)]">No Vehicles Registered</h3>
          <p className="mx-auto mt-1 max-w-xs text-[11px] font-medium text-[var(--theme-text2,#334155)]">
            Add your car details here to speed up detailing slot bookings.
          </p>
        </Card>
      ) : (
        <Stagger className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" gap={0.06}>
          {vehicles.map((v) => {
            const finalImage = v.image_url || bodyPresets[v.vehicle_type] || bodyPresets.Sedan
            return (
              <StaggerItem key={v.id}>
                <Card className="group flex h-full flex-col overflow-hidden p-0 transition-shadow duration-300 hover:elev-lg">
                  {/* Vehicle cover */}
                  <div className="relative h-40 w-full overflow-hidden bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]">
                    <img
                      src={finalImage}
                      alt={`${v.brand} ${v.model}`}
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                    <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-white backdrop-blur-sm">
                      {v.vehicle_type}
                    </span>

                    <div className="absolute bottom-3 left-4 right-4">
                      <p className="on-image font-extrabold text-base leading-tight drop-shadow-sm">
                        {v.brand} {v.model}
                      </p>
                    </div>
                  </div>

                  {/* Details */}
                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <dl className="space-y-2">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <dt className="font-bold uppercase text-[var(--theme-text2,#334155)]">
                          License Plate
                        </dt>
                        <dd className="rounded-lg bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_10%,transparent)] px-2.5 py-1 text-[11px] font-black uppercase text-[var(--theme-text,#0F172A)]">
                          {v.vehicle_number}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <dt className="font-bold uppercase text-[var(--theme-text2,#334155)]">
                          Body Color
                        </dt>
                        <dd className="font-bold text-[var(--theme-text,#0F172A)]">{v.color}</dd>
                      </div>
                    </dl>

                    <div className="flex gap-2.5 border-t border-[var(--theme-border,#E2E8F0)] pt-3">
                      <Button variant="outline" size="sm" className="flex-1" onClick={() => openEditModal(v)}>
                        Edit details
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => triggerDelete(v)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                </Card>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}

      {/* Add/Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={currentVehicle ? 'Edit Vehicle Profile' : 'Register New Vehicle'}
      >
        <form onSubmit={handleFormSubmit} className="space-y-5 text-left">
          {/* Photo uploader */}
          <div className="space-y-3 rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_5%,transparent)] p-4">
            <Label>Vehicle Photo</Label>

            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="flex h-16 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)]">
                {imageUrl ? (
                  <img src={imageUrl} alt="Thumbnail preview" className="h-full w-full object-cover" />
                ) : (
                  <ImageIcon className="h-6 w-6 text-[var(--theme-text2,#334155)]" />
                )}
              </div>

              <div className="w-full flex-1">
                <label className="flex w-full cursor-pointer items-center justify-center rounded-xl border border-dashed border-[var(--theme-border,#E2E8F0)] px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text2,#334155)] transition-colors duration-200 hover:border-[var(--theme-p,#1E293B)] hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_7%,transparent)] hover:text-[var(--theme-p,#1E293B)]">
                  {uploading ? <LoadingCircle className="h-3.5 w-3.5" /> : <span>Upload Image</span>}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="vehicle-brand">Brand / Manufacturer *</Label>
              <Input
                id="vehicle-brand"
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Tesla, Toyota"
              />
            </div>

            <div>
              <Label htmlFor="vehicle-model">Model Name *</Label>
              <Input
                id="vehicle-model"
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. Model Y, Fortuner"
              />
            </div>

            <div>
              <Label htmlFor="vehicle-number">License Plate Number *</Label>
              <Input
                id="vehicle-number"
                type="text"
                required
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="e.g. HR-26-AB-1234"
              />
            </div>

            <div>
              <Label htmlFor="vehicle-color">Vehicle Color *</Label>
              <Input
                id="vehicle-color"
                type="text"
                required
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Metallic Black"
              />
            </div>

            <div className="sm:col-span-2">
              <Label>Body Type</Label>
              <Select value={vehicleType} onValueChange={setVehicleType}>
                <SelectTrigger aria-label="Body type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BODY_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-[var(--theme-border,#E2E8F0)] pt-4">
            <Button variant="ghost" type="button" onClick={() => setIsFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={submitting}>
              Save Vehicle
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Remove Vehicle"
        message={`Are you sure you want to remove ${deleteTarget?.brand} ${deleteTarget?.model} (${deleteTarget?.vehicle_number}) from your registered garage?`}
        confirmText="Yes, Delete Vehicle"
        isLoading={deleting}
        isDanger
      />
    </div>
  )
}
