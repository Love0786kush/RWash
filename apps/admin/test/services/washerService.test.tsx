import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { bookingStart, deviceText, failedOffers, offerText, washerError, toPaise, washerService, withoutWasher, type JobOffer, type OpenBooking, type WasherChoice } from '../../src/services/washerService'
import { WasherPanel } from '../../src/components/WasherPanel'
import { WasherMoney } from '../../src/components/WasherMoney'
import { messageState, WasherMessage } from '../../src/components/WasherMessage'
import { Devices } from '../../src/pages/Devices'
import { AdminModeProvider } from '../../src/context/AdminModeContext'

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }))
vi.mock('../../src/context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }))

const now = Date.parse('2026-12-27T10:00:00Z')
const offer = (o: Partial<JobOffer>): JobOffer => ({
  id: 'o1', booking_id: 'b1', washer_id: 'w1', status: 'ringing', reject_reason: null, rang_at: null,
  expires_at: '2026-12-27T10:05:00Z', created_at: '2026-12-27T10:00:00Z',
  bookings: { status: 'Confirmed', display_id: 'RW-1', booking_date: '2026-12-28', booking_time: '09:00 AM' }, ...o,
})

describe('washer rules', () => {
  it('shows each step of an offer', () => {
    expect(offerText(offer({}), now)).toBe('Sending')
    expect(offerText(offer({ rang_at: '2026-12-27T10:00:05Z' }), now)).toBe('Phone rang')
    expect(offerText(offer({ status: 'rejected', reject_reason: 'Too far' }), now)).toBe('Rejected (Too far)')
    expect(offerText(offer({ expires_at: '2026-12-27T09:59:00Z' }), now)).toBe('No answer')
  })

  it('warns only for the newest offer of a booking that has no washer', () => {
    const old = offer({ id: 'old', status: 'rejected', created_at: '2026-12-27T09:00:00Z' })
    expect(failedOffers([old], now).map((o) => o.id)).toEqual(['old'])
    expect(failedOffers([old, offer({ id: 'new' })], now)).toEqual([])
    expect(failedOffers([offer({ status: 'expired', bookings: { ...offer({}).bookings!, status: 'Assigned' } })], now)).toEqual([])
  })

  it('reads India time, also at noon and midnight', () => {
    expect(bookingStart('2026-12-28', '09:00 AM')).toBe(Date.parse('2026-12-28T03:30:00Z'))
    expect(bookingStart('2026-12-28', '12:30 PM')).toBe(Date.parse('2026-12-28T07:00:00Z'))
    expect(bookingStart('2026-12-28', '12:00 AM')).toBe(Date.parse('2026-12-27T18:30:00Z'))
    expect(bookingStart('2026-12-28', 'Morning')).toBeNaN()
  })

  it('lists bookings without a washer, nearest first', () => {
    const b = (id: string, time: string, jobs: OpenBooking['job_assignments']): OpenBooking =>
      ({ id, status: 'Confirmed', display_id: null, booking_date: '2026-12-28', booking_time: time, customers: null, job_assignments: jobs })
    const list = [b('late', '05:00 PM', null), b('taken', '08:00 AM', { stage: 'assigned' }), b('early', '09:00 AM', [])]
    expect(withoutWasher(list).map((x) => x.id)).toEqual(['early', 'late'])
  })

  it('never shows raw database text', () => {
    expect(washerError({ message: 'WASHER_BUSY' })).toMatch(/already has a job/)
    expect(washerError({ message: 'relation "x" does not exist' })).toBe('Something went wrong. Please try again.')
  })
})

describe('Devices', () => {
  beforeEach(() => { cleanup(); vi.restoreAllMocks() })

  it('names a browser shortly', () => {
    expect(deviceText({ kind: 'web', model: 'Mozilla/5.0 (Windows NT 10.0) Chrome/159.0 Safari/537' })).toBe('Chrome, Windows')
    expect(deviceText({ kind: 'android', model: 'CPH2285' })).toBe('CPH2285')
  })

  it('tests only the chosen device and shows its own result', async () => {
    const d = (id: string, model: string, app: 'customer' | 'partner') => ({ app, id, name: 'Asha', kind: 'android', model, version: '1.0', seen_at: '2026-12-27T10:00:00Z' })
    vi.spyOn(washerService, 'devices').mockResolvedValue([d('p1', 'CPH2285', 'partner'), d('c1', 'SM-G990E', 'customer')])
    const send = vi.spyOn(washerService, 'testDevice').mockRejectedValue(new Error('UNREGISTERED'))
    // Admin mode (default): sirf customer devices dikhte hain, washer section nahi.
    render(<Devices />)
    await screen.findByText(/SM-G990E/)
    expect(screen.queryByText(/CPH2285/)).toBeNull()
    await userEvent.click(screen.getAllByText('Send test')[0])
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0].id).toBe('c1')
    expect(await screen.findByText(/app was removed/)).toBeTruthy()

    // Washer mode: sirf washer (partner app) devices dikhte hain.
    cleanup()
    try { localStorage.setItem('rwash_admin_mode', 'washer') } catch { /* ignore */ }
    render(<AdminModeProvider><Devices /></AdminModeProvider>)
    await screen.findByText(/CPH2285/)
    expect(screen.queryByText(/SM-G990E/)).toBeNull()
    try { localStorage.removeItem('rwash_admin_mode') } catch { /* ignore */ }
  })
})

describe('WasherMessage', () => {
  it('asks before it writes to everybody', async () => {
    cleanup()
    vi.restoreAllMocks()
    const send = vi.spyOn(washerService, 'message').mockResolvedValue(1)
    vi.spyOn(washerService, 'messages').mockResolvedValue([])
    const upload = vi.spyOn(washerService, 'uploadPicture').mockResolvedValue('https://x/photo.webp')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<WasherMessage washers={[{ id: 'w1', name: 'Asha', phone: null, is_active: true, on_duty: true, last_seen_at: null }]} />)
    await userEvent.type(screen.getByLabelText('Title'), 'Meeting')
    await userEvent.type(screen.getByLabelText('Message'), 'Come at 9')
    await userEvent.selectOptions(screen.getByLabelText('To'), 'all')
    await userEvent.upload(screen.getByLabelText('Photo (optional)'), new File(['x'], 'a.png', { type: 'image/png' }))
    await userEvent.click(screen.getByText('Send message'))
    expect(send).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await userEvent.click(screen.getByText('Send message'))
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith(null, 'Meeting', 'Come at 9', 'https://x/photo.webp'))
  })

  it('says what happened to a message', () => {
    const m = { read_at: null, phones: 1, sent: 0, failed: 0 }
    expect(messageState(m)).toBe('Waiting to be sent')
    expect(messageState({ ...m, sent: 1 })).toMatch(/not read yet/)
    expect(messageState({ ...m, failed: 1 })).toMatch(/Could not/)
    expect(messageState({ ...m, phones: 0 })).toMatch(/No phone/)
  })
})

describe('WasherMoney', () => {
  beforeEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.spyOn(washerService, 'documents').mockResolvedValue([])
    vi.spyOn(washerService, 'payPercent').mockResolvedValue(null)
  })
  const request = {
    id: 'r1', staff_id: 'w1', amount_paise: 50000, status: 'approved', account_name: null, account_number: null,
    ifsc: null, upi_id: 'asha@upi', admin_note: null, created_at: '2026-12-27T10:00:00Z', staff: { name: 'Asha' },
  }

  it('reads amounts strictly', () => {
    expect(toPaise('250.50')).toBe(25050)
    expect(toPaise('-100')).toBe(-10000)
    for (const bad of ['', 'abc', '1e5', '1.234', '1,000']) expect(toPaise(bad)).toBeNaN()
  })

  it('marks a withdrawal as paid only with a reference', async () => {
    vi.spyOn(washerService, 'withdrawals').mockResolvedValue([request])
    const answer = vi.spyOn(washerService, 'answerWithdrawal').mockResolvedValue()
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('  ')
    render(<WasherMoney washers={[]} />)
    await userEvent.click(await screen.findByText('Mark as paid'))
    expect(answer).not.toHaveBeenCalled()
    prompt.mockReturnValue('UTR 123')
    await userEvent.click(screen.getByText('Mark as paid'))
    expect(answer).toHaveBeenCalledWith('r1', 'paid', 'UTR 123')
  })

  it('says so when no pay rule is set', async () => {
    vi.spyOn(washerService, 'withdrawals').mockResolvedValue([])
    render(<WasherMoney washers={[]} />)
    expect(await screen.findByText(/finished jobs add no income/)).toBeTruthy()
  })
})

describe('WasherPanel', () => {
  const washer = (o: Partial<WasherChoice>): WasherChoice => ({
    washer_id: 'w1', name: 'Asha', photo_url: null, on_duty: true, busy: false, on_leave: false,
    jobs_that_day: 0, can_ring: true, last_seen_at: null, last_answer: null, ...o,
  })
  beforeEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.spyOn(washerService, 'watch').mockReturnValue(() => {})
    vi.spyOn(washerService, 'offersFor').mockResolvedValue([])
    vi.spyOn(washerService, 'assignmentFor').mockResolvedValue(null)
  })

  it('selects nobody by itself, blocks a busy washer and warns when a phone cannot ring', async () => {
    vi.spyOn(washerService, 'choices').mockResolvedValue([washer({}), washer({ washer_id: 'w2', name: 'Binod', busy: true }), washer({ washer_id: 'w3', name: 'Chetan', can_ring: false })])
    const send = vi.spyOn(washerService, 'offer').mockResolvedValue('o1')
    render(<WasherPanel bookingId="b1" status="Confirmed" />)

    expect(((await screen.findByText('Binod')).closest('button') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText(/^Send job/)).toBeNull()
    await userEvent.click(screen.getByText('Chetan'))
    expect(screen.getByText(/cannot ring now/)).toBeTruthy()
    expect(send).not.toHaveBeenCalled()
    await userEvent.click(screen.getByText('Send job to Chetan'))
    expect(send).toHaveBeenCalledWith('b1', 'w3')
  })

  it('asks to confirm a pending booking first', async () => {
    vi.spyOn(washerService, 'choices').mockResolvedValue([washer({})])
    render(<WasherPanel bookingId="b1" status="Pending" />)
    expect(await screen.findByText(/Confirm the booking first/)).toBeTruthy()
    expect(screen.queryByText('Asha')).toBeNull()
  })
})
