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
  RiUserLine,
} from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { Checkbox } from '@/components/base/checkbox/checkbox'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { Input } from '@/components/base/input/input'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/base/modal/modal'
import { Pagination } from '@/components/base/pagination/pagination'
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

export interface PushTemplate {
  id: string
  label: string
  description: string
  name: string
  title: string
  subtitle: string
  body: string
  deepLink: string
  custom?: boolean
}

const BUILT_IN_TEMPLATES: PushTemplate[] = [
  {
    id: 'offer',
    label: 'Weekend offer',
    description: 'Limited-time offer on a wash',
    name: 'Weekend offer',
    title: 'Weekend offer for your car',
    subtitle: 'RWash',
    body: 'Get a fresh shine this weekend, right at your doorstep. Tap to book your wash now.',
    deepLink: '/book',
  },
  {
    id: 'booking-reminder',
    label: 'Booking reminder',
    description: 'Before the scheduled wash',
    name: 'Booking reminder',
    title: 'Your wash is coming up',
    subtitle: 'RWash',
    body: 'Your RWash booking is scheduled soon. Please keep the car keys ready — see you shortly!',
    deepLink: '/book',
  },
  {
    id: 'washer-on-way',
    label: 'Washer on the way',
    description: 'When the washer starts',
    name: 'Washer on the way',
    title: 'Your washer is on the way',
    subtitle: 'RWash',
    body: 'Your RWash washer is heading to your car now. Please keep the keys handy.',
    deepLink: '/book',
  },
  {
    id: 'payment-pending',
    label: 'Payment pending',
    description: 'Booking confirmed, payment due',
    name: 'Payment pending',
    title: 'Payment pending',
    subtitle: 'RWash',
    body: 'Your booking is confirmed. Please complete the payment so we can keep your slot reserved.',
    deepLink: '/book',
  },
  {
    id: 'service-done',
    label: 'Service done',
    description: 'After the wash finishes',
    name: 'Service done',
    title: 'How was your wash?',
    subtitle: 'RWash',
    body: 'Your car is shining again. Tap to rate your experience — it helps us serve you better.',
    deepLink: '/book',
  },
  {
    id: 'welcome',
    label: 'Welcome',
    description: 'For new customers',
    name: 'Welcome to RWash',
    title: 'Welcome to RWash',
    subtitle: 'RWash',
    body: 'Thanks for joining RWash. Book your first doorstep car wash in a few taps.',
    deepLink: '/',
  },
]

const TEMPLATE_STORAGE_KEY = 'rwash:push-templates'

const loadCustomTemplates = (): PushTemplate[] => {
  try {
    const raw = localStorage.getItem(TEMPLATE_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as PushTemplate[]) : []
  } catch {
    return []
  }
}

// Campaign mutations edge function (admin-content) se: direct REST writes kuch
// browser ad-blockers rok dete hain, isliye saari writes yahi se jaati hain.
async function mutateCampaign(body: Record<string, unknown>): Promise<any> {
  const { data, error } = await supabase.functions.invoke('admin-content', { body })
  if (!error) return data
  const answer = await (error as { context?: Response }).context?.json?.().catch(() => null)
  const code = (answer as { error?: string } | null)?.error ?? ''
  throw new Error(
    code === 'SAVE_FAILED'
      ? 'Could not save the notification (server error)'
      : code === 'DELETE_FAILED'
        ? 'Could not delete the notification (server error)'
        : error.message,
  )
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
  const [customTemplates, setCustomTemplates] = useState<PushTemplate[]>(() => loadCustomTemplates())
  const [templateId, setTemplateId] = useState('')
  const [page, setPage] = useState(1)
  const [quickUserId, setQuickUserId] = useState('')
  const [quickSearch, setQuickSearch] = useState('')
  const [quickTemplateId, setQuickTemplateId] = useState('')
  const [quickTitle, setQuickTitle] = useState('')
  const [quickBody, setQuickBody] = useState('')
  const [quickSending, setQuickSending] = useState(false)

  const allTemplates = [...BUILT_IN_TEMPLATES, ...customTemplates]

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
        const rows = ((data ?? []) as unknown as CampaignItem[]).filter((c) => c.category !== 'washer')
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
    if (campaign.target_audience === 'selected_users' && !(campaign.target_user_ids?.length)) {
      showToast('No users selected for this notification', 'warning')
      return
    }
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
      await mutateCampaign({
        action: 'campaign-update',
        id: campaign.id,
        campaign: { status: 'Failed', error_log: err.message ?? 'Send failed' },
      }).catch(() => null)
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

  const openComposer = (campaign?: CampaignItem, template?: PushTemplate) => {
    if (campaign) {
      setEditingId(campaign.id)
      setTemplateId('')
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
    } else if (template) {
      setEditingId(null)
      setTemplateId(template.id)
      setImagePreview(null)
      setForm({
        ...emptyForm,
        name: template.name,
        title: template.title,
        subtitle: template.subtitle,
        body: template.body,
        deepLink: template.deepLink,
      })
    } else {
      setEditingId(null)
      setTemplateId('')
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
    if (form.audience === 'selected_users' && !form.selectedIds.length) {
      showToast('Select at least one user, or switch the audience to All users', 'warning')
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

      let saved: CampaignItem
      if (editingId) {
        const res = await mutateCampaign({ action: 'campaign-update', id: editingId, campaign: payload })
        saved = res.campaign as CampaignItem
      } else {
        const res = await mutateCampaign({ action: 'campaign-create', campaign: payload })
        saved = res.campaign as CampaignItem
      }

      setComposerOpen(false)
      await fetchCampaigns(true)
      if (sendNow && saved) {
        await dispatch(saved)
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
    try {
      await mutateCampaign({ action: 'campaign-delete', id: campaign.id })
      showToast('Notification deleted', 'success')
      await fetchCampaigns(true)
    } catch (err: any) {
      showToast(err.message ?? 'Could not delete notification', 'error')
    }
  }

  const persistCustomTemplates = (next: PushTemplate[]) => {
    setCustomTemplates(next)
    try { localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  }

  const saveCurrentAsTemplate = () => {
    if (!form.title.trim() || !form.body.trim()) {
      showToast('Add a title and message first, then save as template', 'warning')
      return
    }
    const label = window.prompt('Template name (shown in your template list)')?.trim()
    if (!label) return
    const template: PushTemplate = {
      id: `custom_${Date.now()}`,
      label,
      description: 'Saved template',
      name: form.name.trim() || label,
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      body: form.body.trim(),
      deepLink: form.deepLink.trim() || '/book',
      custom: true,
    }
    persistCustomTemplates([...customTemplates, template])
    showToast('Template saved', 'success')
  }

  const applyTemplateToForm = (template: PushTemplate) => {
    setImagePreview(null)
    setForm((f) => ({
      ...f,
      name: template.name,
      title: template.title,
      subtitle: template.subtitle,
      body: template.body,
      deepLink: template.deepLink,
      imageUrl: null,
      actionButtons: [bookingsButton, closeButton],
    }))
  }

  const applyQuickTemplate = (id: string) => {
    setQuickTemplateId(id)
    const template = allTemplates.find((t) => t.id === id)
    if (template) {
      setQuickTitle(template.title)
      setQuickBody(template.body)
    }
  }

  const handleQuickSend = async () => {
    if (!quickUserId) {
      showToast('Pick a user first', 'warning')
      return
    }
    if (!quickTitle.trim() || !quickBody.trim()) {
      showToast('Title and message are required', 'warning')
      return
    }
    const user = targets.find((u) => u.id === quickUserId)
    setQuickSending(true)
    try {
      const res = await mutateCampaign({
        action: 'campaign-create',
        campaign: {
          name: `Quick push — ${user?.name ?? 'user'}`,
          title: quickTitle.trim(),
          body: quickBody.trim(),
          platform: 'both',
          target_audience: 'selected_users',
          target_user_ids: [quickUserId],
          deep_link: '/book',
          action_buttons: [bookingsButton, closeButton],
          sound: true,
          vibration: true,
          live_clock: false,
          priority: 'High',
          status: 'Sending',
        },
      })
      await dispatch(res.campaign as CampaignItem)
    } catch (err: any) {
      showToast(err.message ?? 'Could not send push', 'error')
    } finally {
      setQuickSending(false)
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

  const PAGE_SIZE = 8
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const quickUsers = targets
    .filter((u) => !quickSearch || `${u.name} ${u.phone ?? ''} ${u.email ?? ''}`.toLowerCase().includes(quickSearch.toLowerCase()))
    .slice(0, 50)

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
            Ready templates, one-user FCM sends, and broadcasts to everyone.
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

      <div className={cx(cardClass, 'grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4')}>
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
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Users on FCM</p>
          <p className="text-title-1-semibold text-text-primary">{targets.length}</p>
        </div>
      </div>

      <div className={cx(cardClass, 'space-y-3 p-5')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-body-medium text-text-primary">Templates</p>
            <p className="text-body-2-regular text-text-secondary">
              One tap fills the composer — tweak the text, then send.
            </p>
          </div>
          <Chip color="gray" variant="caption">{allTemplates.length} templates</Chip>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {allTemplates.map((t) => (
            <div
              key={t.id}
              className="flex flex-col gap-2 rounded-2xl border border-border-button-default bg-background-secondary-default p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-body-2-semibold text-text-primary">{t.label}</p>
                {t.custom && (
                  <Button
                    variant="ghost"
                    size="xs"
                    leadingIcon={RiCloseLine}
                    aria-label={`Remove template ${t.label}`}
                    onClick={() => persistCustomTemplates(customTemplates.filter((x) => x.id !== t.id))}
                  />
                )}
              </div>
              <p className="text-body-2-regular text-text-tertiary">{t.description}</p>
              <p className="truncate text-body-2-semibold text-text-primary">{t.title}</p>
              <p className="line-clamp-2 text-body-2-regular text-text-secondary">{t.body}</p>
              <Button variant="secondary" size="small" className="mt-auto" onClick={() => openComposer(undefined, t)}>
                Use template
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div className={cx(cardClass, 'space-y-4 p-5')}>
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-body-medium text-text-primary">
            <RiUserLine className="size-5 text-foreground-icon-secondary" aria-hidden />
            Send to one user
          </p>
          <p className="text-body-2-regular text-text-secondary">
            Pick one customer — the push goes only to their devices via FCM.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <span className={labelClass}>Customer (has FCM token)</span>
            <SearchField
              aria-label="Search customers"
              shape="rounded"
              value={quickSearch}
              onChange={setQuickSearch}
              placeholder="Search name or phone"
              className="w-full"
            />
            <Select
              aria-label="Select user"
              className={fieldClass}
              selectedKey={quickUserId || undefined}
              onSelectionChange={(key) => setQuickUserId(String(key))}
            >
              {quickUsers.map((u) => (
                <SelectItem key={u.id} id={u.id}>
                  {u.name}{u.phone ? ` · ${u.phone}` : ''}
                </SelectItem>
              ))}
            </Select>
            <p className="text-body-2-regular text-text-tertiary">
              {targets.length
                ? `Showing ${quickUsers.length} of ${targets.length} users with an active FCM token.`
                : 'No users have registered an FCM token yet. Ask them to open the app or website once.'}
            </p>
          </div>
          <div className="space-y-2">
            <span className={labelClass}>Template (optional)</span>
            <Select
              aria-label="Quick send template"
              className={fieldClass}
              selectedKey={quickTemplateId || undefined}
              onSelectionChange={(key) => applyQuickTemplate(String(key))}
            >
              {allTemplates.map((t) => (
                <SelectItem key={t.id} id={t.id}>{t.label}</SelectItem>
              ))}
            </Select>
            <p className="text-body-2-regular text-text-tertiary">
              The template fills title and message below — edit freely before sending.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4">
          <Input
            label="Title"
            className={fieldClass}
            value={quickTitle}
            onChange={setQuickTitle}
            placeholder="Short, clear headline"
          />
          <Textarea
            label="Message"
            className={fieldClass}
            value={quickBody}
            onChange={setQuickBody}
            placeholder="What should this customer read?"
            rows={2}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-body-2-regular text-text-tertiary">
            Saved as a campaign, so delivery shows in tracking below.
          </p>
          <Button
            variant="primary"
            leadingIcon={RiSendPlaneLine}
            disabled={quickSending || !quickUserId}
            onClick={handleQuickSend}
          >
            {quickSending ? 'Sending…' : 'Send via FCM'}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchField
          aria-label="Search notifications"
          shape="rounded"
          value={search}
          onChange={(value) => { setSearch(value); setPage(1) }}
          placeholder="Search notifications"
          className="flex-1"
        />
        <Select
          aria-label="Platform filter"
          selectedKey={platformFilter}
          onSelectionChange={(key) => { setPlatformFilter(key as typeof platformFilter); setPage(1) }}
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
        <>
        <div className="grid grid-cols-1 gap-3">
          {paged.map((c) => (
            <div
              key={c.id}
              className={cx(cardClass, 'flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between')}
            >
              <div className="min-w-0">
                <p className="truncate text-body-medium text-text-primary">{c.title}</p>
                <p className="mt-0.5 truncate text-body-2-regular text-text-secondary">{c.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Chip color="gray" variant="caption">{c.platform ?? 'both'}</Chip>
                  <Chip color="gray" variant="caption">
                    {c.target_audience === 'selected_users'
                      ? `${c.target_user_ids?.length ?? 0} selected user${(c.target_user_ids?.length ?? 0) === 1 ? '' : 's'}`
                      : 'All users'}
                  </Chip>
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
        {totalPages > 1 && (
          <div className="flex justify-center">
            <Pagination page={safePage} totalPages={totalPages} onChange={setPage} aria-label="Notifications pages" />
          </div>
        )}
        </>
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
              <div className="space-y-1">
                <span className={labelClass}>Start from a template</span>
                <Select
                  aria-label="Template"
                  className={fieldClass}
                  selectedKey={templateId || undefined}
                  onSelectionChange={(key) => {
                    const template = allTemplates.find((t) => t.id === String(key))
                    setTemplateId(String(key))
                    if (template) applyTemplateToForm(template)
                  }}
                >
                  {allTemplates.map((t) => (
                    <SelectItem key={t.id} id={t.id}>{t.label}</SelectItem>
                  ))}
                </Select>
                <p className="text-body-2-regular text-text-tertiary">
                  Picking a template fills the fields below — nothing is sent until you press Save &amp; send.
                </p>
              </div>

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
              <Button variant="secondary" disabled={saving} onClick={saveCurrentAsTemplate}>Save as template</Button>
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
