import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { compressImageWithStats } from '../utils/imageCompressor'

// The washer tables and functions are newer than the generated Database types.
const db = supabase as unknown as SupabaseClient

export interface WasherChoice {
  washer_id: string; name: string; photo_url: string | null; on_duty: boolean; busy: boolean
  on_leave: boolean; jobs_that_day: number; can_ring: boolean; last_seen_at: string | null
  last_answer: OfferStatus | null
}
export type OfferStatus = 'ringing' | 'accepted' | 'rejected' | 'expired' | 'cancelled'
export interface JobOffer {
  id: string; booking_id: string; washer_id: string; status: OfferStatus
  reject_reason: string | null; rang_at: string | null; expires_at: string; created_at: string
  staff?: { name: string } | null
  bookings?: { status: string; display_id: string | null; booking_date: string; booking_time: string } | null
}
export interface JobIssue {
  id: string; booking_id: string; kind: string; note: string | null; created_at: string
  staff: { name: string; phone: string | null } | null
  bookings: { display_id: string | null } | null
}
export interface Washer { id: string; name: string; phone: string | null; is_active: boolean; on_duty: boolean; last_seen_at: string | null; city?: string | null; upi_id?: string | null; photo_url?: string | null; source?: string | null; created_at?: string | null; address?: string | null; pincode?: string | null; dob?: string | null; email?: string | null; aadhaar_last4?: string | null }
export interface WasherLeave { washer_id: string; leave_date: string; reason: string | null; status: string; staff: { name: string } | null }
export interface WalletBalance { staff_id: string; available_paise: number; earned_paise: number; withdrawn_paise: number }
export interface WalletTx { id: string; staff_id: string; job_id: string | null; booking_id: string | null; type: string; amount_paise: number; status: string; note: string | null; created_at: string; staff: { name: string } | null }
export interface WasherLocation {
  washer_id: string; lat: number; lng: number; accuracy_m: number | null; battery: number | null; moving: boolean; updated_at: string
  staff: { name: string; phone: string | null; on_duty: boolean; photo_url?: string | null } | null
}
export interface Assignment {
  booking_id: string; washer_id: string; stage: string; arrived_at: string | null; created_at: string; updated_at: string
  staff: { name: string; phone: string | null } | null
  bookings: { display_id: string | null; booking_date: string; booking_time: string; status: string; customer_name?: string | null; address?: string | null } | null
}
export interface OpenBooking {
  id: string; status: string; display_id: string | null; booking_date: string; booking_time: string
  customers: { name: string } | null
  job_assignments: { stage: string } | { stage: string }[] | null
}

export interface SentMessage {
  id: number; washer: string; title: string; body: string; image: string | null; created_at: string
  read_at: string | null; phones: number; sent: number; failed: number
}
export interface PushDevice {
  app: 'customer' | 'partner'; id: string; name: string | null; kind: string; model: string | null
  version: string | null; seen_at: string; noToken?: boolean
}
export interface WasherDocument {
  id: string; staff_id: string; doc_type: string; storage_path: string; status: string
  file_name?: string | null
  review_note: string | null; created_at: string
  staff: { name: string; phone?: string | null; city?: string | null; photo_url?: string | null } | null
}
export interface Withdrawal {
  id: string; staff_id: string; amount_paise: number; status: string; account_name: string | null
  account_number: string | null; ifsc: string | null; upi_id: string | null; admin_note: string | null
  created_at: string; staff: { name: string } | null
}

const ERRORS: Record<string, string> = {
  DEVICE_NOT_FOUND: 'This device is no longer registered.',
  UNREGISTERED: 'The app was removed from this device. It is off the list now.',
  SEND_FAILED: 'Firebase did not take the message. Please try again.',
  WEAK_PASSWORD: 'The password needs 8 to 72 characters.',
  PASSWORD_NOT_SAVED: 'The washer was saved, but the password was not accepted. Try a stronger one.',
  ALREADY_DONE: 'Someone already answered this.',
  BAD_PICTURE: 'This photo cannot be used. Please choose it again.',
  BAD_MESSAGE: 'Write a title (up to 80 characters) and a message (up to 500).',
  BAD_AMOUNT: 'Enter a correct amount.',
  NOT_ALLOWED: 'Only office staff can do this.',
  WASHER_NOT_FOUND: 'This washer is switched off or was removed.',
  WASHER_BUSY: 'This washer already has a job at this time.',
  WASHER_ON_LEAVE: 'This washer has a day off on this date.',
  ALREADY_ASSIGNED: 'This washer already has this booking.',
  CANNOT_ASSIGN: 'Confirm the booking first. A job that has started or ended cannot be sent.',
  ORDER_NOT_FOUND: 'Booking not found.',
  ISSUE_CLOSED: 'Someone already replied to this problem.',
  ANSWER_NEEDED: 'Write a reply first.',
  HAS_JOBS_THAT_DAY: 'This washer has jobs on that day. Give them to another washer first.',
  LEAVE_NOT_FOUND: 'This request was withdrawn.',
  NAME_NEEDED: 'Enter the full name.',
  BAD_PHONE: 'Enter a 10-digit mobile number.',
  HAS_ACTIVE_JOB: 'This washer has an open job. Give it to another washer first.',
  NOT_A_WASHER: 'This number belongs to another staff member.',
}

export function washerError(error: unknown): string {
  const text = String((error as { message?: string } | null)?.message ?? '')
  return ERRORS[text] ?? 'Something went wrong. Please try again.'
}

/** "Sending → Phone rang → Accepted / Rejected / No answer" */
export function offerText(offer: Pick<JobOffer, 'status' | 'rang_at' | 'reject_reason' | 'expires_at'>, now = Date.now()): string {
  if (offer.status === 'accepted') return 'Accepted'
  if (offer.status === 'rejected') return `Rejected${offer.reject_reason ? ` (${offer.reject_reason})` : ''}`
  if (offer.status === 'cancelled') return 'Cancelled'
  if (offer.status === 'expired' || Date.parse(offer.expires_at) <= now) return 'No answer'
  return offer.rang_at ? 'Phone rang' : 'Sending'
}

/** Rejected, or nobody answered in time. */
export const offerFailed = (offer: Pick<JobOffer, 'status' | 'expires_at'>, now = Date.now()) =>
  offer.status === 'rejected' || offer.status === 'expired' ||
  (offer.status === 'ringing' && Date.parse(offer.expires_at) <= now)

/** "2026-12-28" + "09:00 AM" in India time. NaN when the time is not readable. */
export function bookingStart(date: string, time: string): number {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP]M)?/i.exec(time ?? '')
  if (!m) return NaN
  const half = m[3]?.toUpperCase()
  const hour = half ? (Number(m[1]) % 12) + (half === 'PM' ? 12 : 0) : Number(m[1])
  return Date.parse(`${date}T${String(hour).padStart(2, '0')}:${m[2]}:00+05:30`)
}

/** Open bookings with no washer, nearest first. A booking without a readable time comes first. */
export function withoutWasher(list: OpenBooking[]): OpenBooking[] {
  const start = (b: OpenBooking) => bookingStart(b.booking_date, b.booking_time) || 0
  return list
    .filter((b) => ![b.job_assignments ?? []].flat().some((j) => !['no_show', 'cancelled'].includes(j.stage)))
    .sort((a, b) => start(a) - start(b))
}

/** The newest offer of each booking, only when it failed and the booking still has no washer. */
export function failedOffers(offers: JobOffer[], now = Date.now()): JobOffer[] {
  const newest = new Map<string, JobOffer>()
  for (const o of [...offers].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    if (!newest.has(o.booking_id)) newest.set(o.booking_id, o)
  }
  return [...newest.values()].filter((o) => offerFailed(o, now) && ['Confirmed', 'Accepted'].includes(o.bookings?.status ?? ''))
}

export const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 })

/** "250" or "250.50" rupees as paise. NaN when it is not an amount. */
export const toPaise = (text: string) => (/^-?\d{1,6}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : NaN)

export const DOCUMENT_NAMES: Record<string, string> = {
  profile_photo: 'Photo', aadhaar_front: 'Aadhaar front', aadhaar_back: 'Aadhaar back', other: 'Licence or other ID',
}

export const indiaToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

async function rpc<T>(name: string, params: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, params)
  if (error) throw error
  return data as T
}

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as T[]
}

/** Calls an Edge Function. A refusal becomes an Error with the server's code. */
async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (!error) return data as T
  const answer = await (error as { context?: Response }).context?.json?.().catch(() => null)
  throw new Error(answer?.error ?? 'SAVE_FAILED')
}

/** "Chrome, Windows" instead of the browser's long text. */
export function deviceText(d: Pick<PushDevice, 'kind' | 'model'>): string {
  if (d.kind !== 'web') return d.model || 'Android phone'
  const browser = /Edg\//.test(d.model ?? '') ? 'Edge' : /Firefox\//.test(d.model ?? '') ? 'Firefox' : /Chrome\//.test(d.model ?? '') ? 'Chrome' : 'Browser'
  const system = /Android/.test(d.model ?? '') ? 'Android' : /Windows/.test(d.model ?? '') ? 'Windows' : /iPhone|iPad/.test(d.model ?? '') ? 'iPhone' : /Mac OS/.test(d.model ?? '') ? 'Mac' : ''
  return [browser, system].filter(Boolean).join(', ')
}

export const washerService = {
  devices: async () => (await invoke<{ devices: PushDevice[] }>('admin-devices', {})).devices,
  testDevice: (d: Pick<PushDevice, 'app' | 'id'>) => invoke<{ sent: boolean }>('admin-devices', { app: d.app, id: d.id }),

  choices: (booking: string) => rpc<WasherChoice[]>('admin_washer_list', { p_booking: booking }),
  offer: (booking: string, washer: string) => rpc<string>('admin_offer_job', { p_booking: booking, p_washer: washer }),
  assign: (booking: string, washer: string) => rpc<void>('admin_assign_washer', { p_booking: booking, p_washer: washer }),
  resolveIssue: (issue: string, answer: string) => rpc<void>('admin_resolve_issue', { p_issue: issue, p_answer: answer }),
  answerLeave: (washer: string, date: string, ok: boolean) =>
    rpc<void>('admin_answer_leave', { p_washer: washer, p_date: date, p_ok: ok }),

  offersFor: (booking: string) => rows<JobOffer>(
    db.from('job_offers').select('*, staff(name)').eq('booking_id', booking).order('created_at', { ascending: false }).limit(10)),
  assignmentFor: async (booking: string) => (await rows<{ stage: string; washer_id: string; staff: { name: string } | null }>(
    db.from('job_assignments').select('stage, washer_id, staff(name)').eq('booking_id', booking)))[0] ?? null,
  recentOffers: () => rows<JobOffer>(
    db.from('job_offers').select('*, staff(name), bookings(status, display_id, booking_date, booking_time)')
      .gte('created_at', new Date(Date.now() - 24 * 3600_000).toISOString()).order('created_at', { ascending: false })),
  openIssues: () => rows<JobIssue>(
    db.from('job_issues').select('id, booking_id, kind, note, created_at, staff(name, phone), bookings(display_id)')
      .eq('status', 'open').order('created_at')),
  openBookings: () => rows<OpenBooking>(
    db.from('bookings').select('id, status, display_id, booking_date, booking_time, customers!bookings_customer_id_fk(name), job_assignments(stage)')
      .in('status', ['Pending', 'Confirmed', 'Accepted', 'Assigned']).gte('booking_date', indiaToday())),

  washers: () => rows<Washer>(
    db.from('staff').select('id, name, phone, is_active, on_duty, last_seen_at, city, upi_id, photo_url, source, created_at, address, pincode, dob, email, aadhaar_last4').eq('role', 'washer').order('name')),
  leaves: () => rows<WasherLeave>(
    db.from('washer_leaves').select('washer_id, leave_date, reason, status, staff(name)')
      .gte('leave_date', indiaToday()).order('leave_date')),

  /** null sends to every active washer. Returns how many washers it was written for. */
  message: (washer: string | null, title: string, body: string, image: string | null = null) =>
    rpc<number>('admin_message_washers', { p_washer: washer, p_title: title, p_body: body, p_image: image }),
  messages: () => rpc<SentMessage[]>('admin_washer_messages', {}),
  /** Shrinks the photo and puts it in the public bucket. Returns its address. */
  async uploadPicture(file: File): Promise<string> {
    if (!file.type.startsWith('image/')) throw new Error('BAD_PICTURE')
    const { file: small } = await compressImageWithStats(file, { maxWidth: 1200, maxHeight: 800, maxSizeMB: 0.95 })
    const path = `campaigns/washer_${Date.now()}.${(small.name.split('.').pop() || 'webp').replace(/[^a-z0-9]/gi, '')}`
    const { error } = await supabase.storage.from('rwash-images').upload(path, small, { contentType: small.type })
    if (error) throw new Error('SAVE_FAILED')
    return supabase.storage.from('rwash-images').getPublicUrl(path).data.publicUrl
  },
  /** Every uploaded document, whatever its review status. */
  documents: () => rows<WasherDocument>(
    db.from('staff_documents').select('id, staff_id, doc_type, storage_path, file_name, status, review_note, created_at, staff(name, phone, city, photo_url)')
      .order('created_at')),
  async documentUrl(path: string): Promise<string> {
    const { data, error } = await db.storage.from('staff-documents').createSignedUrl(path, 60)
    if (error) throw error
    return data.signedUrl
  },
  reviewDocument: (id: string, ok: boolean, note: string) => rpc<void>('admin_review_document', { p_document: id, p_ok: ok, p_note: note }),
  withdrawals: () => rows<Withdrawal>(
    db.from('withdrawal_requests')
      .select('id, staff_id, amount_paise, status, account_name, account_number, ifsc, upi_id, admin_note, created_at, staff(name)')
      .in('status', ['pending', 'approved']).order('created_at')),
  answerWithdrawal: (id: string, status: 'approved' | 'rejected' | 'paid', note: string) =>
    rpc<void>('admin_answer_withdrawal', { p_request: id, p_status: status, p_note: note }),
  addIncome: (washer: string, paise: number, note: string) => rpc<void>('admin_add_income', { p_washer: washer, p_paise: paise, p_note: note }),
  payPercent: () => rpc<number | null>('admin_pay_percent', { p_percent: null, p_save: false }),
  savePayPercent: (percent: number | null) => rpc<number | null>('admin_pay_percent', { p_percent: percent, p_save: true }),

  /** Wallet balances for every washer (single read). */
  walletBalances: () => rows<WalletBalance>(
    db.from('washer_wallet_balance').select('staff_id, available_paise, earned_paise, withdrawn_paise')),
  /** Recent wallet entries, newest first. */
  walletHistory: (staffId?: string) => {
    let q = db.from('wallet_transactions')
      .select('id, staff_id, job_id, booking_id, type, amount_paise, status, note, created_at, staff(name)')
      .order('created_at', { ascending: false }).limit(60)
    if (staffId) q = q.eq('staff_id', staffId)
    return rows<WalletTx>(q)
  },
  /**
   * Live washer locations pehle; jinki live row nahi hai unke liye staff
   * record ki last-known location (lat/lng jo partner app login par save
   * hota hai) fallback — warna map khaali dikhta tha kyunki
   * washer_locations me aksar koi row hoti hi nahi.
   */
  locations: async (): Promise<WasherLocation[]> => {
    const live = await rows<WasherLocation>(
      db.from('washer_locations').select('washer_id, lat, lng, accuracy_m, battery, moving, updated_at, staff(name, phone, on_duty, photo_url)'))
    const liveIds = new Set(live.map((l) => l.washer_id))
    const staffRows = await rows<{ id: string; name: string; phone: string | null; on_duty: boolean; photo_url: string | null; latitude: number | null; longitude: number | null; battery_percent: number | null; last_seen_at: string | null }>(
      db.from('staff').select('id, name, phone, on_duty, photo_url, latitude, longitude, battery_percent, last_seen_at')
        .eq('role', 'washer').eq('is_active', true).not('latitude', 'is', null).not('longitude', 'is', null))
    const fallback: WasherLocation[] = staffRows
      .filter((s) => !liveIds.has(s.id))
      .map((s) => ({
        washer_id: s.id,
        lat: Number(s.latitude),
        lng: Number(s.longitude),
        accuracy_m: null,
        battery: s.battery_percent,
        moving: false,
        updated_at: s.last_seen_at ?? new Date().toISOString(),
        staff: { name: s.name, phone: s.phone, on_duty: s.on_duty, photo_url: s.photo_url },
      }))
    const merged = [...live, ...fallback]
    // Photo nahi hai to profile_photo document se signed URL lo (map character ke liye).
    const missingPhoto = merged.filter((l) => l.staff && !l.staff.photo_url)
    if (missingPhoto.length > 0) {
      const { data: docRows } = await db.from('staff_documents').select('staff_id, storage_path').eq('doc_type', 'profile_photo').neq('status', 'rejected').order('created_at', { ascending: false })
      const firstByStaff = new Map<string, string>()
      for (const r of (docRows ?? []) as { staff_id: string; storage_path: string }[]) {
        if (!firstByStaff.has(r.staff_id)) firstByStaff.set(r.staff_id, r.storage_path)
      }
      await Promise.all(missingPhoto.map(async (l) => {
        const path = firstByStaff.get(l.washer_id)
        if (!path || !l.staff) return
        const { data } = await db.storage.from('staff-documents').createSignedUrl(path, 3600)
        if (data?.signedUrl) l.staff.photo_url = data.signedUrl
      }))
    }
    return merged
  },
  /** All assignments with booking + washer names, newest first. */
  assignments: () => rows<Assignment>(
    db.from('job_assignments')
      .select('booking_id, washer_id, stage, arrived_at, created_at, updated_at, staff(name, phone), bookings(display_id, booking_date, booking_time, status, customer_name, address)')
      .order('created_at', { ascending: false }).limit(100)),

  async saveWasher(washer: { name: string; phone: string; is_active: boolean; password?: string; approve?: boolean }): Promise<{ staff_id?: string; generated_password?: string }> {
    return invoke<{ staff_id?: string; generated_password?: string }>('admin-save-staff', washer)
  },

  /** Calls back on every change. Returns the function that stops it. */
  watch(name: string, tables: string[], onChange: () => void): () => void {
    const channel = db.channel(name)
    tables.forEach((table) => channel.on('postgres_changes', { event: '*', schema: 'public', table }, onChange))
    channel.subscribe()
    return () => { db.removeChannel(channel) }
  },
}
