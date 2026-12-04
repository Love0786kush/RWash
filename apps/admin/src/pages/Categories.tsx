import React, { useState, useEffect } from 'react'
import { RiAddLine, RiDeleteBin6Line, RiPencilLine, RiPriceTag3Line } from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { Textarea } from '@/components/base/textarea/textarea'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Spinner, SkeletonLoader } from '../components/Spinner'

interface Category {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  created_at: string;
}

const DEFAULT_COLOR = '#6366f1'

export const Categories: React.FC = () => {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [currentCategory, setCurrentCategory] = useState<Category | null>(null)
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Form states
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)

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
    setIsFormOpen(true)
  }

  const openEditModal = (cat: Category) => {
    setCurrentCategory(cat)
    setName(cat.name)
    setDescription(cat.description || '')
    setColor(cat.color || DEFAULT_COLOR)
    setIsFormOpen(true)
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
    }
    try {
      if (currentCategory) {
        const { error } = await supabase
          .from('service_categories')
          .update(payload)
          .eq('id', currentCategory.id)
        if (error) throw error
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
              {/* Color dot */}
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-2lg shadow-xs"
                style={{ backgroundColor: `${cat.color || DEFAULT_COLOR}22`, border: `2px solid ${cat.color || DEFAULT_COLOR}33` }}
              >
                <RiPriceTag3Line className="size-5" style={{ color: cat.color || DEFAULT_COLOR }} aria-hidden />
              </div>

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
        onClose={() => setIsFormOpen(false)}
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

          <div className="flex justify-end gap-3 border-t border-separator-border pt-3">
            <Button variant="secondary" onClick={() => setIsFormOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>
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
