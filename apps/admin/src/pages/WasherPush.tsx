import React, { useEffect, useState } from 'react'
import { RiNotification3Line, RiSendPlaneLine } from '@remixicon/react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { compressImageWithStats } from '../utils/imageCompressor'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { Input } from '@/components/base/input/input'
import { Pagination } from '@/components/base/pagination/pagination'
import { SearchField } from '@/components/base/search-field/search-field'
import { Select, SelectItem } from '@/components/base/select/select'
import { Spinner } from '@/components/base/spinner/spinner'
import { Textarea } from '@/components/base/textarea/textarea'
import { cx } from '@/utils/cx'

interface WasherTarget {
  id: string
  userId: string | null
  name: string
  phone: string | null
  onDuty: boolean
  hasToken: boolean
}

interface WasherCampaign {
  id: string
  name: string
  title: string
  body: string
  image_url: string | null
  status: string
  target_audience: string
  target_user_ids: string[]
  total_targeted: number
  successfully_sent: number
  failed_send: number
  sent_at: string | null
  created_at: string
}

interface WasherTemplate {
  id: string
  label: string
  description: string
  title: string
  body: string
}

const WASHER_TEMPLATES: WasherTemplate[] = [
  {
    id: 'new-booking',
    label: 'New booking assigned',
    description: 'When a booking is assigned',
    title: 'New booking assigned',
    body: 'You have a new wash booking. Open the app to see the customer and car details.',
  },
  {
    id: 'upcoming',
    label: 'Upcoming booking',
    description: 'Before the scheduled wash',
    title: 'Booking coming up',
    body: 'You have an upcoming wash booking. Please reach on time and keep your kit ready.',
  },
  {
    id: 'payment-credit',
    label: 'Payment credited',
    description: 'Wallet earning added',
    title: 'Payment added to your wallet',
    body: 'Your wash payment has been added to your wallet. Check your earnings in the app.',
  },
  {
    id: 'documents',
    label: 'Documents update',
    description: 'Profile document needs action',
    title: 'Document update needed',
    body: 'Please check your documents in the app — one item needs your attention.',
  },
  {
    id: 'duty',
    label: 'Go on duty',
    description: 'Shift reminder',
    title: 'Start your shift',
    body: 'Go on duty in the partner app to start receiving nearby booking requests.',
  },
  {
    id: 'announcement',
    label: 'Announcement',
    description: 'General update for washers',
    title: 'Announcement from RWash',
    body: 'RWash has an update for you. Please open the partner app for details.',
  },
]

const washerButtons = [
  { id: 'bookings', text: 'Open bookings', action_type: 'deep_link', action_url: '/bookings' },
  { id: 'close', text: 'Close', action_type: 'dismiss', action_url: 'dismiss' },
]

// Campaign writes admin-content edge se (browser ad-blockers direct writes rok sakte hain).
async function mutateCampaign(body: Record<string, unknown>): Promise<any> {
  const { data, error } = await supabase.functions.invoke('admin-content', { body })
  if (!error) return data
  const answer = await (error as { context?: Response }).context?.json?.().catch(() => null)
  const code = (answer as { error?: string } | null)?.error ?? ''
  throw new Error(code === 'SAVE_FAILED' ? 'Could not save (server error)' : error.message)
}

const PAGE_SIZE = 8

export const WasherPush: React.FC = () => {
  const { showToast } = useToast()
  const [targets, setTargets] = useState<WasherTarget[]>([])
  const [history, setHistory] = useState<WasherCampaign[]>([])
  const [loading, setLoading] = useState(true)
  const [audience, setAudience] = useState<'one' | 'all'>('one')
  const [selectedWasherId, setSelectedWasherId] = useState('')
  const [search, setSearch] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [page, setPage] = useState(1)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  const fetchAll = async () => {
    const [staffResult, deviceResult] = await Promise.all([
      (supabase as any)
        .from('staff')
        .select('id, user_id, name, phone, on_duty, is_active')
        .eq('is_active', true)
        .order('name'),
      (supabase as any).from('washer_devices').select('staff_id'),
    ])

    const staffRows = (staffResult.data ?? []) as any[]
    const deviceStaffIds = new Set<string>((deviceResult.data ?? []).map((d: any) => d.staff_id))
    const staffUserIds = staffRows.map((s) => s.user_id).filter(Boolean) as string[]

    let tokenUserIds = new Set<string>()
    if (staffUserIds.length) {
      const { data: tokenRows } = await supabase
        .from('user_fcm_tokens')
        .select('user_id')
        .in('user_id', staffUserIds)
        .eq('is_active', true)
      tokenUserIds = new Set(((tokenRows ?? []).map((t) => t.user_id).filter(Boolean)) as string[])
    }

    setTargets(
      staffRows.map((s) => ({
        id: s.id,
        userId: s.user_id ?? null,
        name: s.name,
        phone: s.phone ?? null,
        onDuty: s.on_duty ?? false,
        hasToken: deviceStaffIds.has(s.id) || (s.user_id ? tokenUserIds.has(s.user_id) : false),
      })),
    )

    const { data: campaignRows } = await supabase
      .from('notification_campaigns')
      .select('*')
      .eq('category', 'washer')
      .order('created_at', { ascending: false })
    setHistory((campaignRows ?? []) as unknown as WasherCampaign[])
    setLoading(false)
  }

  useEffect(() => {
    fetchAll()
  }, [])

  const applyTemplate = (id: string) => {
    setTemplateId(id)
    const template = WASHER_TEMPLATES.find((t) => t.id === id)
    if (template) {
      setTitle(template.title)
      setBody(template.body)
    }
  }

  const selectedWasher = targets.find((t) => t.id === selectedWasherId)
  const visibleWashers = targets.filter(
    (t) => !search || `${t.name} ${t.phone ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  )
  const tokenCount = targets.filter((t) => t.hasToken).length
  const deliveredTotal = history.reduce((sum, c) => sum + (c.successfully_sent ?? 0), 0)

  const handleUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please choose a JPEG, PNG or WebP image', 'warning')
      return
    }
    setImagePreview(URL.createObjectURL(file))
    setUploading(true)
    try {
      const { file: compressed } = await compressImageWithStats(file, {
        maxWidth: 1200, maxHeight: 800, maxSizeMB: 0.95,
      })
      const ext = compressed.name.split('.').pop() || 'webp'
      const path = `campaigns/washer_${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('rwash-images').upload(path, compressed, {
        contentType: compressed.type, upsert: true,
      })
      if (error) throw error
      const { data } = supabase.storage.from('rwash-images').getPublicUrl(path)
      setImageUrl(data.publicUrl)
      setImagePreview(data.publicUrl)
      showToast('Image uploaded', 'success')
    } catch (err: any) {
      setImagePreview(null)
      showToast(`Image upload failed: ${err.message}`, 'error')
    } finally {
      setUploading(false)
    }
  }

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) {
      showToast('Title and message are required', 'warning')
      return
    }
    if (audience === 'one') {
      if (!selectedWasher) {
        showToast('Pick a washer first', 'warning')
        return
      }
      if (!selectedWasher.hasToken) {
        showToast('This washer has no FCM token yet — ask them to open the partner app once', 'warning')
        return
      }
    } else if (!tokenCount) {
      showToast('No washer device has registered FCM yet — ask washers to open the partner app once', 'warning')
      return
    }

    const ids = audience === 'one' && selectedWasher ? [selectedWasher.id] : []
    setSending(true)
    let campaignId: string | null = null
    try {
      const created = await mutateCampaign({
        action: 'campaign-create',
        campaign: {
          name: `Washer push — ${audience === 'one' ? selectedWasher?.name ?? 'washer' : 'All washers'}`,
          title: title.trim(),
          body: body.trim(),
          image_url: imageUrl || null,
          deep_link: '/bookings',
          platform: 'app',
          target_audience: audience === 'one' ? 'selected_users' : 'all',
          target_user_ids: ids,
          category: 'washer',
          action_buttons: washerButtons,
          sound: true,
          vibration: true,
          priority: 'High',
          status: 'Sending',
        },
      })
      campaignId = created.campaign?.id ?? null

      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-notification`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'washer',
          audience: 'washer',
          userIds: ids,
          washerIds: ids,
          title: title.trim(),
          body: body.trim(),
          imageUrl: imageUrl || undefined,
          deepLink: '/bookings',
          platform: 'app',
          campaignId,
          actionButtons: washerButtons,
          sound: true,
          vibration: true,
          priority: 'High',
        }),
      })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        throw new Error(err.error ?? 'Push service returned an error')
      }
      const result = await response.json()
      if ((result.success ?? 0) === 0 && !(result.failed ?? 0)) {
        showToast('No washer device received it — no FCM token registered yet', 'warning')
      } else {
        showToast(
          `Sent to ${result.success ?? 0} washer device${(result.success ?? 0) === 1 ? '' : 's'}${result.failed ? ` · ${result.failed} failed` : ''}`,
          'success',
        )
      }
      await fetchAll()
    } catch (err: any) {
      if (campaignId) {
        await mutateCampaign({
          action: 'campaign-update',
          id: campaignId,
          campaign: { status: 'Failed', error_log: err.message ?? 'Send failed' },
        }).catch(() => null)
      }
      showToast(err.message ?? 'Could not send push', 'error')
      await fetchAll()
    } finally {
      setSending(false)
    }
  }

  const labelClass = 'text-body-2-semibold text-text-secondary'
  const cardClass = 'rounded-3xl border border-border-button-default bg-background-primary-default shadow-xs'
  const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedHistory = history.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  return (
    <div className="animate-fade-in space-y-6 font-sans">
      <div className="flex flex-col gap-1">
        <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Washer section</p>
        <h1 className="flex items-center gap-2 text-title-1-semibold text-text-primary">
          <RiNotification3Line className="size-6 text-foreground-icon-secondary" aria-hidden />
          Washer Push Notifications
        </h1>
        <p className="text-body-2-medium text-text-secondary">
          Pushes go only to washer devices via FCM — never to customers.
        </p>
      </div>

      <div className={cx(cardClass, 'grid grid-cols-1 gap-4 p-5 sm:grid-cols-3')}>
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Washers</p>
          <p className="text-title-1-semibold text-text-primary">{targets.length}</p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">With FCM token</p>
          <p className="text-title-1-semibold text-text-primary">{tokenCount}</p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Delivered</p>
          <p className="text-title-1-semibold text-text-primary">{deliveredTotal}</p>
        </div>
      </div>

      <div className={cx(cardClass, 'space-y-4 p-5')}>
        <div className="space-y-1">
          <p className="text-body-medium text-text-primary">Send a push to washers</p>
          <p className="text-body-2-regular text-text-secondary">
            Pick one washer or all washers, choose a template, and send.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <span className={labelClass}>Send to</span>
            <Select
              aria-label="Send to"
              className="w-full"
              selectedKey={audience}
              onSelectionChange={(key) => setAudience(key as 'one' | 'all')}
            >
              <SelectItem id="one">One washer</SelectItem>
              <SelectItem id="all">All washers</SelectItem>
            </Select>
          </div>
          <div className="space-y-1">
            <span className={labelClass}>Template</span>
            <Select
              aria-label="Template"
              className="w-full"
              selectedKey={templateId || undefined}
              onSelectionChange={(key) => applyTemplate(String(key))}
            >
              {WASHER_TEMPLATES.map((t) => (
                <SelectItem key={t.id} id={t.id}>{t.label}</SelectItem>
              ))}
            </Select>
          </div>
        </div>

        {audience === 'one' && (
          <div className="space-y-2">
            <span className={labelClass}>Washer</span>
            <SearchField
              aria-label="Search washers"
              shape="rounded"
              value={search}
              onChange={setSearch}
              placeholder="Search name or phone"
              className="w-full"
            />
            <Select
              aria-label="Washer"
              className="w-full"
              selectedKey={selectedWasherId || undefined}
              onSelectionChange={(key) => setSelectedWasherId(String(key))}
            >
              {visibleWashers.map((w) => (
                <SelectItem key={w.id} id={w.id}>
                  {w.name}{w.phone ? ` · ${w.phone}` : ''}{w.hasToken ? '' : ' · no token'}
                </SelectItem>
              ))}
            </Select>
            <p className="text-body-2-regular text-text-tertiary">
              {targets.length
                ? selectedWasher
                  ? selectedWasher.hasToken
                    ? 'This washer has an active FCM device.'
                    : 'This washer has no FCM token yet — they must open the partner app once.'
                  : 'Washers without a token cannot receive pushes yet.'
                : 'No active washers found.'}
            </p>
          </div>
        )}

        <div className="space-y-4">
          <Input
            label="Title"
            className="w-full"
            value={title}
            onChange={setTitle}
            placeholder="Short, clear headline"
          />
          <Textarea
            label="Message"
            className="w-full"
            value={body}
            onChange={setBody}
            placeholder="What should the washer read?"
            rows={3}
          />
        </div>

        <div className="space-y-2">
          <span className={labelClass}>Image (optional)</span>
          <FileUpload
            allowedExtensions={['jpg', 'jpeg', 'png', 'webp']}
            onUploadComplete={handleUpload}
          />
          {(imagePreview || imageUrl) && (
            <div className="space-y-2">
              <img
                src={imagePreview || imageUrl!}
                alt="Push image"
                className="max-h-36 w-full rounded-xl border border-border-button-default object-cover"
              />
              <Button
                variant="danger"
                size="xs"
                disabled={uploading}
                onClick={() => {
                  setImagePreview(null)
                  setImageUrl(null)
                }}
              >
                Remove image
              </Button>
            </div>
          )}
          <p className="text-body-2-regular text-text-tertiary">
            The image shows on the push on supported devices. JPG, PNG or WebP.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-body-2-regular text-text-tertiary">
            Saved in washer push history below. Tapping opens the partner bookings.
          </p>
          <Button
            variant="primary"
            leadingIcon={RiSendPlaneLine}
            disabled={sending || uploading}
            onClick={handleSend}
          >
            {sending ? 'Sending…' : audience === 'one' ? 'Send to this washer' : 'Send to all washers'}
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-body-medium text-text-primary">Washer push history</p>
        {loading ? (
          <div className="flex items-center gap-3 text-body-2-medium text-text-secondary">
            <Spinner size="sm" aria-label="Loading washer pushes" />
            Loading…
          </div>
        ) : history.length === 0 ? (
          <div className={cx(cardClass, 'py-10 text-center text-body-2-regular text-text-secondary')}>
            No washer pushes sent yet.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3">
              {pagedHistory.map((c) => (
                <div
                  key={c.id}
                  className={cx(cardClass, 'flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between')}
                >
                  {c.image_url && (
                    <img
                      src={c.image_url}
                      alt=""
                      className="h-14 w-20 shrink-0 rounded-xl border border-border-button-default object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-body-medium text-text-primary">{c.title}</p>
                    <p className="mt-0.5 truncate text-body-2-regular text-text-secondary">{c.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Chip color="blue" variant="caption">{c.status}</Chip>
                      <Chip color="gray" variant="caption">
                        {c.target_audience === 'selected_users'
                          ? `${c.target_user_ids?.length ?? 0} washer${(c.target_user_ids?.length ?? 0) === 1 ? '' : 's'}`
                          : 'All washers'}
                      </Chip>
                      <Chip color="lime" variant="caption">{c.successfully_sent ?? 0} sent</Chip>
                      <Chip color="rose" variant="caption">{c.failed_send ?? 0} failed</Chip>
                      {c.sent_at && (
                        <span className="text-body-2-regular text-text-tertiary">
                          {new Date(c.sent_at).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {totalPages > 1 && (
              <div className="flex justify-center">
                <Pagination page={safePage} totalPages={totalPages} onChange={setPage} aria-label="Washer push pages" />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
