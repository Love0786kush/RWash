import React, { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { compressImageWithStats } from '../utils/imageCompressor'
import {
  RiAddLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiErrorWarningLine,
  RiNotification3Line,
  RiRefreshLine,
  RiSendPlaneLine,
} from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { Checkbox } from '@/components/base/checkbox/checkbox'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { Input } from '@/components/base/input/input'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/base/modal/modal'
import { SearchField } from '@/components/base/search-field/search-field'
import { Select, SelectItem } from '@/components/base/select/select'
import { Spinner } from '@/components/base/spinner/spinner'
import { Switch } from '@/components/base/switch/switch'
import { Textarea } from '@/components/base/textarea/textarea'
import { cx } from '@/utils/cx'

export interface ActionButton {
  id: string
  text: string
  action_type: 'deep_link' | 'url' | 'dismiss'
  action_url: string
  label?: string
  deep_link?: string
}

export interface CampaignItem {
  id: string
  name: string
  description: string | null
  title: string
  subtitle: string | null
  body: string
  image_url: string | null
  small_icon: string | null
  action_buttons: ActionButton[]
  deep_link: string | null
  timer_expiry: string | null
  category: string
  priority: string
  sound: boolean
  vibration: boolean
  live_clock: boolean
  clock_timezone: string
  clock_format: string
  target_audience: 'all' | 'selected_users' | 'segments' | 'topics'
  target_user_ids: string[]
  target_segment: string | null
  target_topic: string | null
  scheduled_time: string | null
  status: string
  platform: 'app' | 'website' | 'both'
  total_targeted: number
  successfully_sent: number
  failed_send: number
  clicked: number
  error_log: string | null
  created_at: string
  sent_at: string | null
}

export interface CustomerTarget {
  id: string
  name: string
  phone: string | null
  email: string | null
}

interface CampaignLog {
  id: string
  event: 'sent' | 'failed' | 'clicked'
  platform: string
  token_hint: string | null
  detail: string | null
  created_at: string
}

const CACHE_TTL = 10_000

const closeButton: ActionButton = {
  id: 'close',
  text: 'Close',
  action_type: 'dismiss',
  action_url: 'dismiss',
}

const bookingsButton: ActionButton = {
  id: 'bookings',
  text: 'My bookings',
  action_type: 'deep_link',
  action_url: 'rwash://bookings',
}

// Older rows (and the custom test payload) use label/deep_link instead of
// text/action_url. Normalize them so the composer never shows empty buttons.
const normalizeActionButtons = (raw: unknown): ActionButton[] => {
  const rows = Array.isArray(raw) ? raw : []
  const buttons = rows.map((item: any, index: number): ActionButton => {
    const actionType = String(item?.action_type ?? '').toLowerCase()
    const action_type: ActionButton['action_type'] =
      actionType === 'dismiss' || actionType === 'close'
        ? 'dismiss'
        : actionType === 'url'
          ? 'url'
          : 'deep_link'
    return {
      id: String(item?.id ?? `${Date.now()}_${index}`),
      text: String(item?.text ?? item?.label ?? ''),
      action_type,
      action_url: String(item?.action_url ?? item?.deep_link ?? (action_type === 'dismiss' ? 'dismiss' : '/book')),
    }
  }).filter((b) => b.text.trim())

  return buttons.length ? buttons.slice(0, 3) : [bookingsButton, closeButton]
}

const emptyForm = {
  name: '',
  title: '',
  subtitle: '',
  body: '',
  deepLink: '/book',
  imageUrl: '' as string | null,
  platform: 'both' as 'app' | 'website' | 'both',
  audience: 'all' as 'all' | 'selected_users',
  selectedIds: [] as string[],
  actionButtons: [bookingsButton, closeButton] as ActionButton[],
  sound: true,
  vibration: true,
  liveClock: true,
  clockTimezone: 'Asia/Kolkata',
  clockFormat: 'HH:mm:ss' as 'HH:mm:ss' | 'HH:mm',
  priority: 'High' as 'High' | 'Normal',
}

export const Campaigns: React.FC = () => {
  const { showToast } = useToast()
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([])
  const [targets, setTargets] = useState<CustomerTarget[]>([])
  const [loading, setLoading] = useState(true)
  const [setupError, setSetupError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [platformFilter, setPlatformFilter] = useState<'all' | 'app' | 'website'>('all')
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [composerOpen, setComposerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [trackingCampaign, setTrackingCampaign] = useState<CampaignItem | null>(null)
  const [trackingLogs, setTrackingLogs] = useState<CampaignLog[]>([])
  const [trackingLoading, setTrackingLoading] = useState(false)

  useEffect(() => () => {
    if (imagePreview?.startsWith('blob:')) URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  const cacheRef = useRef<{ rows: CampaignItem[]; at: number } | null>(null)
  const inflightRef = useRef<Promise<void> | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const fetchCampaigns = async (force = false): Promise<void> => {
    if (!force && cacheRef.current && Date.now() - cacheRef.current.at < CACHE_TTL) {
      setCampaigns(cacheRef.current.rows)
      return
    }
    if (inflightRef.current) return inflightRef.current

    const run = async () => {
      const { data, error } = await supabase
        .from('notification_campaigns')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) {
        setSetupError(error.message)
        setCampaigns([])
      } else {
        const rows = ((data ?? []) as unknown as CampaignItem[])
        cacheRef.current = { rows, at: Date.now() }
        setCampaigns(rows)
        setSetupError(null)
      }
      setLoading(false)
    }

    inflightRef.current = run()
    try { await inflightRef.current } finally { inflightRef.current = null }
  }

  // Target IDs must match user_fcm_tokens.user_id (the Supabase auth user),
  // not customers.id. Only users with a live token can receive a push.
  const fetchTargets = async () => {
    const { data: tokenRows } = await supabase
      .from('user_fcm_tokens')
      .select('user_id')
      .eq('is_active', true)

    const ids = Array.from(
      new Set((tokenRows ?? []).map((row) => row.user_id).filter(Boolean))
    ) as string[]

    if (!ids.length) {
      setTargets([])
      return
    }

    const [customerResult, profileResult] = await Promise.all([
      supabase.from('customers').select('id, user_id, name, phone, email').in('user_id', ids),
      supabase.from('profiles').select('id, full_name, email, phone_number').in('id', ids),
    ])

    const profileById = new Map(
      (profileResult.data ?? []).map((p) => [p.id, p] as const)
    )

    const rows: CustomerTarget[] = ids.map((id) => {
      const customer = (customerResult.data ?? []).find((c) => c.user_id === id)
      const profile = profileById.get(id)
      return {
        id,
        name: customer?.name || profile?.full_name || profile?.email || id,
        phone: customer?.phone || profile?.phone_number || null,
        email: customer?.email || profile?.email || null,
      }
    }).sort((a, b) => a.name.localeCompare(b.name))

    setTargets(rows)
  }

  useEffect(() => {
    fetchCampaigns()
    fetchTargets()

    const schedule = () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        fetchCampaigns(true)
      }, 1200)
    }

    const channel = supabase
      .channel('campaigns-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notification_campaigns' }, schedule)
      .subscribe()

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      supabase.removeChannel(channel)
    }
  }, [])

  const dispatch = async (campaign: CampaignItem) => {
    setSendingId(campaign.id)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-notification`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: campaign.target_audience === 'selected_users' && campaign.target_user_ids?.length
            ? 'user' : 'broadcast',
          userIds: campaign.target_user_ids ?? [],
          title: campaign.title,
          subtitle: campaign.subtitle ?? undefined,
          body: campaign.body,
          imageUrl: campaign.image_url ?? undefined,
          deepLink: campaign.deep_link ?? '/book',
          platform: campaign.platform ?? 'both',
          campaignId: campaign.id,
          actionButtons: normalizeActionButtons(campaign.action_buttons),
          sound: campaign.sound ?? true,
          vibration: campaign.vibration,
          liveClock: campaign.live_clock ?? false,
          clockTimezone: campaign.clock_timezone ?? 'Asia/Kolkata',
          clockFormat: campaign.clock_format ?? 'HH:mm:ss',
          priority: campaign.priority,
          category: campaign.category,
        }),
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        throw new Error(err.error ?? 'Push service returned an error')
      }
      const result = await response.json()
      showToast(`Sent to ${result.success ?? 0} devices${result.failed ? ` · ${result.failed} failed` : ''}`, 'success')
      await fetchCampaigns(true)
    } catch (err: any) {
      await supabase.from('notification_campaigns').update({
        status: 'Failed',
        error_log: err.message ?? 'Send failed',
      }).eq('id', campaign.id)
      showToast(err.message ?? 'Send failed', 'error')
      await fetchCampaigns(true)
    } finally {
      setSendingId(null)
    }
  }

  const handleUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please choose a JPEG, PNG or WebP image', 'warning')
      return
    }
    const localPreview = URL.createObjectURL(file)
    setImagePreview(localPreview)
    setUploading(true)
    try {
      const { file: compressed } = await compressImageWithStats(file, {
        maxWidth: 1200, maxHeight: 800, maxSizeMB: 0.95,
      })
      const ext = compressed.name.split('.').pop() || 'webp'
      const path = `campaigns/campaign_${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('rwash-images').upload(path, compressed, {
        contentType: compressed.type, upsert: true,
      })
      if (error) throw error
      const { data } = supabase.storage.from('rwash-images').getPublicUrl(path)
      setForm((f) => ({ ...f, imageUrl: data.publicUrl }))
      setImagePreview(data.publicUrl)
      showToast('Image uploaded', 'success')
    } catch (err: any) {
      setImagePreview(null)
      showToast(`Image upload failed: ${err.message}`, 'error')
    } finally {
      setUploading(false)
    }
  }

  const openComposer = (campaign?: CampaignItem) => {
    if (campaign) {
      setEditingId(campaign.id)
      setImagePreview(campaign.image_url ?? null)
      setForm({
        name: campaign.name,
        title: campaign.title,
        subtitle: campaign.subtitle ?? '',
        body: campaign.body,
        deepLink: campaign.deep_link ?? '/book',
        imageUrl: campaign.image_url,
        platform: campaign.platform ?? 'both',
        audience: campaign.target_audience === 'selected_users' ? 'selected_users' : 'all',
        selectedIds: campaign.target_user_ids ?? [],
        actionButtons: normalizeActionButtons(campaign.action_buttons),
        sound: campaign.sound ?? true,
        vibration: campaign.vibration ?? true,
        liveClock: campaign.live_clock ?? false,
        clockTimezone: campaign.clock_timezone ?? 'Asia/Kolkata',
        clockFormat: campaign.clock_format === 'HH:mm' ? 'HH:mm' : 'HH:mm:ss',
        priority: campaign.priority === 'Normal' ? 'Normal' : 'High',
      })
    } else {
      setEditingId(null)
      setImagePreview(null)
      setForm(emptyForm)
    }
    setComposerOpen(true)
  }

  const handleSave = async (sendNow: boolean) => {
    if (!form.name.trim() || !form.title.trim() || !form.body.trim()) {
      showToast('Name, title and message are required', 'warning')
      return
    }
    setSaving(true)
    try {
      const payload: any = {
        name: form.name.trim(),
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        body: form.body.trim(),
        image_url: form.imageUrl || null,
        deep_link: form.deepLink.trim() || '/book',
        platform: form.platform,
        target_audience: form.audience,
        target_user_ids: form.audience === 'selected_users' ? form.selectedIds : [],
        action_buttons: form.actionButtons,
        sound: form.sound,
        vibration: form.vibration,
        live_clock: form.liveClock,
        clock_timezone: form.clockTimezone,
        clock_format: form.clockFormat,
        priority: form.priority,
        status: sendNow ? 'Sending' : 'Draft',
        updated_at: new Date().toISOString(),
      }

      let id = editingId
      if (editingId) {
        const { error } = await supabase.from('notification_campaigns').update(payload).eq('id', editingId)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('notification_campaigns').insert([payload]).select('id').single()
        if (error) throw error
        id = (data as any)?.id
      }

      setComposerOpen(false)
      await fetchCampaigns(true)
      if (sendNow && id) {
        const created = campaigns.find((c) => c.id === id) ?? {
          ...(payload as CampaignItem), id, created_at: new Date().toISOString(),
        }
        await dispatch(created as CampaignItem)
      } else {
        showToast('Notification saved', 'success')
      }
    } catch (err: any) {
      showToast(err.message ?? 'Could not save notification', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (campaign: CampaignItem) => {
    if (!window.confirm(`Delete "${campaign.name}"?`)) return
    const { error } = await supabase.from('notification_campaigns').delete().eq('id', campaign.id)
    if (error) showToast(error.message, 'error')
    else {
      showToast('Notification deleted', 'success')
      await fetchCampaigns(true)
    }
  }

  const openTracking = async (campaign: CampaignItem) => {
    setTrackingCampaign(campaign)
    setTrackingLogs([])
    setTrackingLoading(true)
    const { data, error } = await supabase
      .from('notification_campaign_logs')
      .select('id,event,platform,token_hint,detail,created_at')
      .eq('campaign_id', campaign.id)
      .order('created_at', { ascending: false })
      .limit(30)
    if (error) showToast(error.message, 'error')
    else setTrackingLogs((data ?? []) as CampaignLog[])
    setTrackingLoading(false)
  }

  const filtered = campaigns.filter((c) => {
    const matchesSearch = `${c.name} ${c.title} ${c.body}`.toLowerCase().includes(search.toLowerCase())
    const matchesPlatform = platformFilter === 'all' || (c.platform ?? 'both') === platformFilter
    return matchesSearch && matchesPlatform
  })

  const totalSent = campaigns.reduce((sum, c) => sum + (c.successfully_sent ?? 0), 0)
  const activeCount = campaigns.filter((c) => c.status === 'Sending' || c.status === 'Scheduled').length

  const cardClass = 'rounded-3xl border border-border-button-default bg-background-primary-default shadow-xs'
  const labelClass = 'text-body-2-semibold text-text-secondary'
  const fieldClass = 'w-full'

  return (
    <div className="animate-fade-in space-y-6 font-sans">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="flex items-center gap-2 text-title-1-semibold text-text-primary">
            <RiNotification3Line className="size-6 text-foreground-icon-secondary" aria-hidden />
            Push Notifications
          </h1>
          <p className="text-body-2-medium text-text-secondary">
            Compose once from the database. App, website, or both.
          </p>
        </div>
        <Button variant="primary" leadingIcon={RiAddLine} onClick={() => openComposer()}>
          New notification
        </Button>
      </div>

      {setupError && (
        <div className="flex items-start gap-2 rounded-2xl border border-border-button-default bg-background-secondary-default p-4 text-body-2-medium text-text-primary">
          <RiErrorWarningLine className="mt-0.5 size-4 shrink-0 text-foreground-icon-secondary" aria-hidden />
          <span>
            Notification tables are not ready in Supabase. Apply{' '}
            <code className="font-mono">supabase/migrations/20261129_platform_aware_settings_and_fcm.sql</code>{' '}
            to enable saving and sending. ({setupError})
          </span>
        </div>
      )}

      <div className={cx(cardClass, 'grid grid-cols-1 gap-4 p-5 sm:grid-cols-3')}>
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Saved notifications</p>
          <p className="text-title-1-semibold text-text-primary">{campaigns.length}</p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Delivered</p>
          <p className="text-title-1-semibold text-text-primary">{totalSent}</p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">In progress</p>
          <p className="text-title-1-semibold text-text-primary">{activeCount}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchField
          aria-label="Search notifications"
          shape="rounded"
          value={search}
          onChange={setSearch}
          placeholder="Search notifications"
          className="flex-1"
        />
        <Select
          aria-label="Platform filter"
          selectedKey={platformFilter}
          onSelectionChange={(key) => setPlatformFilter(key as typeof platformFilter)}
        >
          <SelectItem id="all">All platforms</SelectItem>
          <SelectItem id="app">App</SelectItem>
          <SelectItem id="website">Website</SelectItem>
        </Select>
      </div>

      {loading ? (
        <div className="flex items-center gap-3 text-body-2-medium text-text-secondary">
          <Spinner size="sm" aria-label="Loading notifications" />
          Loading notifications…
        </div>
      ) : filtered.length === 0 ? (
        <div className={cx(cardClass, 'flex flex-col items-center gap-2 py-12 text-center')}>
          <div className="space-y-2">
            <p className="text-body-medium text-text-primary">
              {setupError ? 'Notification tables are not ready' : 'No notifications yet'}
            </p>
            <p className="text-body-2-regular text-text-secondary">
              {setupError ? 'Apply the migration, then refresh this page.' : 'Create one to send a push to your customers.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((c) => (
            <div
              key={c.id}
              className={cx(cardClass, 'flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between')}
            >
              <div className="min-w-0">
                <p className="truncate text-body-medium text-text-primary">{c.title}</p>
                <p className="mt-0.5 truncate text-body-2-regular text-text-secondary">{c.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Chip color="gray" variant="caption">{c.platform ?? 'both'}</Chip>
                  <Chip color="blue" variant="caption">{c.status}</Chip>
                  <Chip color="lime" variant="caption">{c.successfully_sent ?? 0} sent</Chip>
                  <Chip color="rose" variant="caption">{c.failed_send ?? 0} failed</Chip>
                  <Chip color="orange" variant="caption">{c.clicked ?? 0} clicks</Chip>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="small"
                  disabled={sendingId === c.id}
                  onClick={() => dispatch(c)}
                >
                  {sendingId === c.id ? 'Sending…' : c.status === 'Sent' ? 'Send again' : 'Send'}
                </Button>
                <Button variant="secondary" size="small" onClick={() => openTracking(c)}>Track</Button>
                <Button variant="secondary" size="small" onClick={() => openComposer(c)}>Edit</Button>
                <Button
                  variant="danger"
                  size="small"
                  leadingIcon={RiDeleteBinLine}
                  onClick={() => handleDelete(c)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {composerOpen && (
        <Modal isOpen={composerOpen} onOpenChange={(open) => setComposerOpen(open)} size="xl">
          <form
            onSubmit={(e) => { e.preventDefault(); handleSave(false) }}
            className="flex min-h-0 flex-col"
          >
            <ModalHeader
              title={editingId ? 'Edit notification' : 'New notification'}
              showCloseButton={false}
            />
            <ModalBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Internal name"
                  className={fieldClass}
                  value={form.name}
                  onChange={(value) => setForm({ ...form, name: value })}
                  placeholder="e.g. Weekend offer"
                />
                <div className="space-y-1">
                  <span className={labelClass}>Platform</span>
                  <Select
                    aria-label="Platform"
                    className={fieldClass}
                    selectedKey={form.platform}
                    onSelectionChange={(key) => setForm({ ...form, platform: key as typeof form.platform })}
                  >
                    <SelectItem id="both">App and Website</SelectItem>
                    <SelectItem id="app">Android App</SelectItem>
                    <SelectItem id="website">Website</SelectItem>
                  </Select>
                </div>
              </div>

              <Input
                label="Notification title"
                className={fieldClass}
                value={form.title}
                onChange={(value) => setForm({ ...form, title: value })}
                placeholder="Short, clear headline"
              />

              <Input
                label="Subtitle"
                className={fieldClass}
                value={form.subtitle}
                onChange={(value) => setForm({ ...form, subtitle: value })}
                placeholder="Shown above the message on supported devices"
              />

              <Textarea
                label="Message"
                className={fieldClass}
                value={form.body}
                onChange={(value) => setForm({ ...form, body: value })}
                placeholder="What should the customer read?"
                rows={3}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Input
                    label="Deep link / redirect"
                    className={fieldClass}
                    value={form.deepLink}
                    onChange={(value) => setForm({ ...form, deepLink: value })}
                    placeholder="/book, https://… or myapp://offer"
                  />
                  <p className="text-body-2-regular text-text-tertiary">
                    Tapping the notification opens this destination in the app or website.
                  </p>
                </div>
                <div className="space-y-1">
                  <span className={labelClass}>Audience</span>
                  <Select
                    aria-label="Audience"
                    className={fieldClass}
                    selectedKey={form.audience}
                    onSelectionChange={(key) => setForm({ ...form, audience: key as typeof form.audience })}
                  >
                    <SelectItem id="all">All users</SelectItem>
                    <SelectItem id="selected_users">Selected users</SelectItem>
                  </Select>
                </div>
              </div>

              {form.audience === 'selected_users' && (
                <div className="space-y-2">
                  <p className="text-body-2-semibold text-text-secondary">Select users</p>
                  <div className="max-h-28 space-y-2 overflow-y-auto rounded-xl border border-border-button-default bg-background-tertiary-default p-3">
                    {targets.map((c) => (
                      <Checkbox
                        key={c.id}
                        isSelected={form.selectedIds.includes(c.id)}
                        onChange={(checked) => setForm((f) => ({
                          ...f,
                          selectedIds: checked
                            ? [...f.selectedIds, c.id]
                            : f.selectedIds.filter((id) => id !== c.id),
                        }))}
                        className="text-body-2-regular"
                      >
                        {c.name}{c.phone ? ` · ${c.phone}` : ''}
                      </Checkbox>
                    ))}
                  </div>
                  <p className="text-body-2-regular text-text-tertiary">
                    {targets.length
                      ? 'Only users with an active FCM token are listed. Select one or more users.'
                      : 'No users have registered an FCM token yet. Ask them to open the app or website once.'}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-body-2-semibold text-text-secondary">Notification buttons</p>
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={form.actionButtons.length >= 3}
                    onClick={() => setForm((f) => ({
                      ...f,
                      actionButtons: [
                        ...f.actionButtons,
                        { id: `${Date.now()}`, text: '', action_type: 'deep_link', action_url: f.deepLink },
                      ],
                    }))}
                    leadingIcon={RiAddLine}
                  >
                    Add
                  </Button>
                </div>
                {form.actionButtons.map((button, index) => (
                  <div key={button.id} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_120px_1fr_auto]">
                    <Input
                      aria-label={`Button ${index + 1} label`}
                      value={button.text}
                      onChange={(value) => setForm((f) => ({
                        ...f,
                        actionButtons: f.actionButtons.map((b, i) =>
                          i === index ? { ...b, text: value } : b),
                      }))}
                      placeholder="e.g. Book now"
                    />
                    <Select
                      aria-label={`Button ${index + 1} action`}
                      selectedKey={button.action_type}
                      onSelectionChange={(key) => setForm((f) => ({
                        ...f,
                        actionButtons: f.actionButtons.map((b, i) =>
                          i === index
                            ? {
                                ...b,
                                action_type: key as ActionButton['action_type'],
                                action_url: key === 'dismiss' ? 'dismiss' : b.action_url,
                              }
                            : b),
                      }))}
                    >
                      <SelectItem id="deep_link">Deep link</SelectItem>
                      <SelectItem id="url">URL</SelectItem>
                      <SelectItem id="dismiss">Close</SelectItem>
                    </Select>
                    {button.action_type !== 'dismiss' && (
                      <Input
                        aria-label={`Button ${index + 1} destination`}
                        value={button.action_url}
                        onChange={(value) => setForm((f) => ({
                          ...f,
                          actionButtons: f.actionButtons.map((b, i) =>
                            i === index ? { ...b, action_url: value } : b),
                        }))}
                        placeholder="/book or https://…"
                      />
                    )}
                    <Button
                      variant="danger"
                      size="xs"
                      leadingIcon={RiCloseLine}
                      onClick={() => setForm((f) => ({
                        ...f,
                        actionButtons: f.actionButtons.filter((_, i) => i !== index),
                      }))}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                <p className="text-body-2-regular text-text-tertiary">
                  Up to 3 buttons. “Close” dismisses the notification; Deep link / URL opens the destination.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <span className={labelClass}>Priority</span>
                  <Select
                    aria-label="Priority"
                    className={fieldClass}
                    selectedKey={form.priority}
                    onSelectionChange={(key) => setForm({ ...form, priority: key as typeof form.priority })}
                  >
                    <SelectItem id="High">High</SelectItem>
                    <SelectItem id="Normal">Normal</SelectItem>
                  </Select>
                </div>
                <Checkbox
                  isSelected={form.sound}
                  onChange={(checked) => setForm({ ...form, sound: checked })}
                  className="self-end"
                >
                  Sound
                </Checkbox>
                <Checkbox
                  isSelected={form.vibration}
                  onChange={(checked) => setForm({ ...form, vibration: checked })}
                  className="self-end"
                >
                  Vibration
                </Checkbox>
              </div>

              <div className="space-y-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
                <Switch
                  isSelected={form.liveClock}
                  onChange={(checked) => setForm({ ...form, liveClock: checked })}
                >
                  Live clock
                </Switch>
                <p className="text-body-2-regular text-text-tertiary">
                  (clock fields sent with the push; the app renders the ticking)
                </p>
                {form.liveClock && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className={labelClass}>Timezone</span>
                      <Select
                        aria-label="Timezone"
                        selectedKey={form.clockTimezone}
                        onSelectionChange={(key) => setForm({ ...form, clockTimezone: String(key) })}
                      >
                        <SelectItem id="Asia/Kolkata">Asia/Kolkata (IST)</SelectItem>
                        <SelectItem id="UTC">UTC</SelectItem>
                        <SelectItem id="Asia/Dubai">Asia/Dubai</SelectItem>
                        <SelectItem id="America/New_York">America/New_York</SelectItem>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <span className={labelClass}>Format</span>
                      <Select
                        aria-label="Format"
                        selectedKey={form.clockFormat}
                        onSelectionChange={(key) => setForm({ ...form, clockFormat: key as typeof form.clockFormat })}
                      >
                        <SelectItem id="HH:mm:ss">HH:mm:ss</SelectItem>
                        <SelectItem id="HH:mm">HH:mm</SelectItem>
                      </Select>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-body-2-semibold text-text-secondary">Notification image</p>
                <FileUpload
                  allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
                  onUploadComplete={handleUpload}
                />
                {(imagePreview || form.imageUrl) && (
                  <div className="space-y-2">
                    <img
                      src={imagePreview || form.imageUrl!}
                      alt="Notification image"
                      className="max-h-36 w-full rounded-xl border border-border-button-default object-cover"
                    />
                    <Button
                      variant="danger"
                      size="xs"
                      onClick={() => {
                        setImagePreview(null)
                        setForm((f) => ({ ...f, imageUrl: null }))
                      }}
                    >
                      Remove image
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-1 rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
                <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Live preview</p>
                {(imagePreview || form.imageUrl) && (
                  <img
                    src={imagePreview || form.imageUrl!}
                    alt="Notification preview"
                    className="mt-2 max-h-32 w-full rounded-xl border border-border-button-default object-cover"
                  />
                )}
                <p className="mt-2 text-body-medium text-text-primary">{form.title || 'Notification title'}</p>
                {form.subtitle && (
                  <p className="mt-0.5 text-body-2-semibold text-text-tertiary">{form.subtitle}</p>
                )}
                <p className="mt-1 text-body-2-regular text-text-secondary">
                  {form.body || 'Your message will appear here.'}
                  {form.liveClock && (
                    <span className="font-bold">
                      {' ⏰ '}
                      {new Intl.DateTimeFormat('en-IN', {
                        timeZone: form.clockTimezone,
                        hour: '2-digit', minute: '2-digit',
                        ...(form.clockFormat === 'HH:mm' ? {} : { second: '2-digit' }),
                        hour12: false,
                      }).format(new Date())}
                    </span>
                  )}
                </p>
                {form.actionButtons.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {form.actionButtons.map((b) => (
                      <Chip key={b.id} color="gray" variant="caption">{b.text || 'Button'}</Chip>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-body-2-semibold uppercase text-text-tertiary">
                  {form.platform} · {form.priority} · {form.sound ? 'Sound on' : 'Silent'}
                  {form.liveClock ? ` · Clock ${form.clockTimezone}` : ''}
                </p>
              </div>
            </ModalBody>
            <ModalFooter className="flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => handleSave(true)}
                leadingIcon={RiSendPlaneLine}
              >
                {saving ? 'Working…' : 'Save & send'}
              </Button>
              <Button type="submit" variant="secondary" disabled={saving}>Save draft</Button>
              <Button variant="ghost" onClick={() => setComposerOpen(false)}>Close</Button>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {trackingCampaign && (
        <Modal
          isOpen={!!trackingCampaign}
          onOpenChange={(open) => { if (!open) setTrackingCampaign(null) }}
          size="lg"
        >
          <ModalHeader
            title="Tracking"
            description={trackingCampaign.title}
            showCloseButton={false}
          />
          <ModalBody className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {[
                ['Sent', trackingCampaign.successfully_sent ?? 0],
                ['Failed', trackingCampaign.failed_send ?? 0],
                ['Clicks', trackingCampaign.clicked ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="space-y-1 rounded-2xl border border-border-button-default bg-background-secondary-default p-3">
                  <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">{label}</p>
                  <p className="text-title-2-semibold text-text-primary">{value}</p>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="text-body-2-semibold text-text-secondary">Recent events</p>
              <Button
                variant="secondary"
                size="xs"
                leadingIcon={RiRefreshLine}
                onClick={() => openTracking(trackingCampaign)}
              >
                Refresh
              </Button>
            </div>

            {trackingLoading ? (
              <div className="flex items-center gap-2 text-body-2-regular text-text-secondary">
                <Spinner size="sm" aria-label="Loading events" />
                Loading events…
              </div>
            ) : trackingLogs.length === 0 ? (
              <div className="rounded-2xl bg-background-secondary-default py-8 text-center text-body-2-regular text-text-secondary">
                No delivery or click events recorded yet.
              </div>
            ) : (
              <div className="space-y-2">
                {trackingLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-button-default bg-background-secondary-default p-3"
                  >
                    <div className="min-w-0">
                      <Chip
                        color={log.event === 'sent' ? 'lime' : log.event === 'failed' ? 'rose' : 'orange'}
                        variant="caption"
                      >
                        {log.event}
                      </Chip>
                      <p className="mt-1 truncate text-body-2-regular text-text-tertiary">
                        {log.token_hint ?? log.platform}
                        {log.detail ? ` · ${log.detail}` : ''}
                      </p>
                    </div>
                    <p className="text-body-2-semibold text-text-tertiary">
                      {new Date(log.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="secondary" onClick={() => setTrackingCampaign(null)}>Close</Button>
          </ModalFooter>
        </Modal>
      )}
    </div>
  )
}
