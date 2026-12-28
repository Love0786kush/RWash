import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { WasherMessage } from '../components/WasherMessage'
import { WasherMoney } from '../components/WasherMoney'
import { DocumentViewer } from '../components/DocumentViewer'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { InputBase } from '@/components/base/input/input'
import { Avatar } from '@/components/base/avatar/avatar'
import { StatCards } from '@/components/application/dashboard/stat-cards'
import { Pagination } from '@/components/base/pagination/pagination'
import { RiGroupLine, RiMoneyRupeeCircleLine, RiUserStarLine, RiWalletLine } from '@remixicon/react'
import { DOCUMENT_NAMES, washerError, washerService, rupees, type Assignment, type OpenBooking, type Washer, type WasherDocument, type WasherLeave, type WalletBalance, type Withdrawal } from '../services/washerService'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

export const Washers: React.FC = () => {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [washers, setWashers] = useState<Washer[] | null>(null)
  const [leaves, setLeaves] = useState<WasherLeave[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [openBookings, setOpenBookings] = useState<OpenBooking[]>([])
  const [balances, setBalances] = useState<WalletBalance[]>([])
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [docs, setDocs] = useState<WasherDocument[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'requests' | 'on-duty' | 'off-duty' | 'switched-off'>('all')
  const [page, setPage] = useState(1)

  useEffect(() => { setPage(1) }, [query, filter])
  const [assignFor, setAssignFor] = useState<string | null>(null)
  const [assignBooking, setAssignBooking] = useState('')
  const [docsFor, setDocsFor] = useState<Washer | null>(null)
  const [credentials, setCredentials] = useState<{ name: string; phone: string; password: string } | null>(null)
  const [viewer, setViewer] = useState<{ title: string; url: string | null; loading: boolean; error: string | null }>({ title: '', url: null, loading: false, error: null })
  // The number is the washer's login, so it cannot change here.
  const [form, setForm] = useState<{ name: string; phone: string; edit: boolean; is_active: boolean; password: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const [w, l, a, ob, b, wd, dc] = await Promise.all([
        washerService.washers(),
        washerService.leaves(),
        washerService.assignments(),
        washerService.openBookings(),
        washerService.walletBalances(),
        washerService.withdrawals(),
        washerService.documents(),
      ])
      setWashers(w); setLeaves(l); setAssignments(a); setOpenBookings(ob); setBalances(b); setWithdrawals(wd); setDocs(dc); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    return washerService.watch('washers-page', ['staff', 'staff_documents', 'washer_leaves', 'job_assignments', 'washer_locations', 'wallet_transactions', 'withdrawal_requests'], load)
  }, [load])

  const run = async (action: () => Promise<unknown>, done: string): Promise<void> => {
    setBusy(true)
    try {
      await action()
      showToast(done, 'success')
      setForm(null); setAssignFor(null); setAssignBooking('')
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    await load()
    setBusy(false)
  }

  const switchActive = (w: Washer) => {
    if (w.is_active && !window.confirm(`Switch off ${w.name}? They cannot log in or get jobs.`)) return
    run(() => washerService.saveWasher({ name: w.name, phone: w.phone ?? '', is_active: !w.is_active }), w.is_active ? 'Washer switched off' : 'Washer switched on')
  }

  const balanceById = useMemo(() => new Map(balances.map((b) => [b.staff_id, Number(b.available_paise || 0)])), [balances])
  const activeJobsById = useMemo(() => {
    const map = new Map<string, number>()
    for (const a of assignments) {
      if (!['no_show', 'cancelled', 'done', 'completed'].includes(a.stage)) {
        map.set(a.washer_id, (map.get(a.washer_id) ?? 0) + 1)
      }
    }
    return map
  }, [assignments])

  // A washer who signed up himself in the partner app (source 'self', not
  // created by the office) and is not switched on yet is a pending request:
  // the admin checks details + documents, then approves by switching on.
  const isNewRequest = (w: Washer) => !w.is_active && w.source !== 'office'
  const newRequests = useMemo(() => (washers ?? []).filter(isNewRequest), [washers])
  const docCountById = useMemo(() => {
    const map = new Map<string, number>()
    for (const d of docs) map.set(d.staff_id, (map.get(d.staff_id) ?? 0) + 1)
    return map
  }, [docs])
  const docsByWasher = useMemo(() => {
    const map = new Map<string, WasherDocument[]>()
    for (const d of docs) map.set(d.staff_id, [...(map.get(d.staff_id) ?? []), d])
    return map
  }, [docs])

  // Approve a self-signup request: switch on + auto-generate the login
  // password server-side (shown once, here, so it can be handed to the washer).
  const approveWasher = async (w: Washer) => {
    setBusy(true)
    try {
      const res = await washerService.saveWasher({ name: w.name, phone: w.phone ?? '', is_active: true, approve: true })
      if (res.generated_password) {
        setCredentials({ name: w.name, phone: w.phone ?? '', password: res.generated_password })
      } else {
        showToast('Washer approved and switched on', 'success')
      }
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    await load()
    setBusy(false)
  }

  const copyCredentials = async () => {
    if (!credentials) return
    const text = `RWash Partner login\nID (mobile number): ${credentials.phone}\nPassword: ${credentials.password}`
    try {
      await navigator.clipboard.writeText(text)
      showToast('Login details copied', 'success')
    } catch {
      showToast('Copy failed — note the password down before closing', 'error')
    }
  }

  const viewDoc = async (d: WasherDocument) => {
    const title = `${d.staff?.name ?? 'Washer'} · ${DOCUMENT_NAMES[d.doc_type] ?? d.doc_type.replace(/_/g, ' ')}`
    setViewer({ title, url: null, loading: true, error: null })
    try {
      const url = await washerService.documentUrl(d.storage_path)
      setViewer({ title, url, loading: false, error: null })
    } catch (e) {
      setViewer({ title, url: null, loading: false, error: washerError(e) })
    }
  }

  const visible = useMemo(() => {
    const list = washers ?? []
    const q = query.trim().toLowerCase()
    let out = list
    if (filter === 'requests') out = out.filter(isNewRequest)
    else if (filter === 'on-duty') out = out.filter((w) => w.is_active && w.on_duty)
    else if (filter === 'off-duty') out = out.filter((w) => w.is_active && !w.on_duty)
    else if (filter === 'switched-off') out = out.filter((w) => !w.is_active && !isNewRequest(w))
    else out = out.filter((w) => !isNewRequest(w))
    if (!q) return out
    return out.filter((w) => w.name.toLowerCase().includes(q) || (w.phone ?? '').includes(q) || (w.city ?? '').toLowerCase().includes(q))
  }, [washers, query, filter])

  const WASHERS_PER_PAGE = 10
  const totalPages = Math.max(1, Math.ceil(visible.length / WASHERS_PER_PAGE))
  const effectivePage = Math.min(page, totalPages)
  const pagedVisible = visible.slice((effectivePage - 1) * WASHERS_PER_PAGE, effectivePage * WASHERS_PER_PAGE)

  const stats = useMemo(() => {
    const list = washers ?? []
    const walletTotal = balances.reduce((s, b) => s + Number(b.available_paise || 0), 0)
    const pendingAmt = withdrawals.filter((w) => w.status === 'pending').reduce((s, w) => s + Number(w.amount_paise || 0), 0)
    return {
      total: list.length,
      active: list.filter((w) => w.is_active).length,
      onDuty: list.filter((w) => w.is_active && w.on_duty).length,
      offDuty: list.filter((w) => w.is_active && !w.on_duty).length,
      walletTotal,
      pendingWithdrawals: withdrawals.filter((w) => w.status === 'pending').length,
      pendingAmount: pendingAmt,
      newRequests: list.filter(isNewRequest).length,
    }
  }, [washers, balances, withdrawals])

  const doAssign = () => {
    if (!assignFor || !assignBooking) return
    const w = washers?.find((x) => x.id === assignFor)
    run(() => washerService.assign(assignBooking, assignFor), `Job assigned to ${w?.name ?? 'washer'}`)
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Partnership</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Washers</h1>
          <p className="mt-1 text-body-regular text-text-secondary">RWash Partner team — duty, jobs, wallet and messages in one place.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => navigate('/washer-map')}>Live map</Button>
          <Button variant="secondary" onClick={() => navigate('/washer-wallet')}>Wallet &amp; withdrawals</Button>
          <Button onClick={() => setForm({ name: '', phone: '', edit: false, is_active: true, password: '' })}>Add washer</Button>
        </div>
      </div>

      <StatCards variant="footer" columns={4} stats={[
        { icon: RiGroupLine, label: 'Total washers', value: String(stats.total), delta: `${stats.active} active`, deltaColor: stats.active > 0 ? 'lime' : 'neutral', tone: 'blue', caption: 'Partner team size', hint: 'Total washers in the RWash Partner team.' },
        { icon: RiUserStarLine, label: 'On duty now', value: String(stats.onDuty), delta: `${stats.offDuty} off duty`, deltaColor: 'neutral', tone: 'emerald', caption: 'Ready for jobs', hint: 'Washers currently switched on and on duty.' },
        { icon: RiMoneyRupeeCircleLine, label: 'Wallet payable', value: rupees(stats.walletTotal), delta: `${stats.pendingWithdrawals} pending payout`, deltaColor: stats.pendingWithdrawals > 0 ? 'rose' : 'lime', tone: 'purple', caption: 'Waiting to pay washers', hint: 'Total available balance across washer wallets.' },
        { icon: RiWalletLine, label: 'Pending withdrawals', value: String(stats.pendingWithdrawals), delta: rupees(stats.pendingAmount), deltaColor: stats.pendingWithdrawals > 0 ? 'rose' : 'lime', tone: 'orange', caption: 'Waiting your action', hint: 'Withdrawal requests not yet approved. New washer requests appear in the banner below.' },
      ]} />

      {newRequests.length > 0 && (
        <section aria-label="New washer requests" className="flex flex-col gap-3">
          <div className="rounded-2xl bg-status-yellow-background px-4 py-3 text-body-medium text-status-yellow-text" role="alert">
            <strong>{newRequests.length} new washer request{newRequests.length === 1 ? '' : 's'}</strong>
            {' '}· Check basic details, address and documents below, then approve to switch the washer on.
          </div>
          <ul className="flex flex-col gap-3">
            {newRequests.map((w) => {
              const docCount = docCountById.get(w.id) ?? 0
              return (
                <li key={w.id} className={`${card} flex flex-wrap items-center gap-3`}>
                  <Avatar size="md" src={w.photo_url ?? undefined} initials={w.name.slice(0, 1).toUpperCase()} alt="" />
                  <span className="min-w-48 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-body-medium font-semibold text-text-primary">{w.name}</span>
                      <Chip variant="caption" color="yellow">New request</Chip>
                    </span>
                    <span className="block text-body-2-medium text-text-secondary">
                      ID (mobile): {w.phone ?? '—'}
                      {w.city ? ` · ${w.city}` : ''}
                      {w.created_at ? ` · joined ${new Date(w.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
                    </span>
                    {(w.address || w.pincode) && (
                      <span className="block text-body-2-medium text-text-secondary">
                        {[w.address, w.pincode].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    <span className="block text-body-2-medium text-text-secondary">
                      {[
                        w.email ? `Email: ${w.email}` : null,
                        w.dob ? `DOB: ${w.dob}` : null,
                        w.aadhaar_last4 ? `Aadhaar •••• ${w.aadhaar_last4}` : null,
                        w.upi_id ? 'UPI linked' : null,
                      ].filter(Boolean).join(' · ') || 'Basic details not filled yet'}
                    </span>
                    <span className="block text-body-2-medium text-text-secondary">
                      {docCount > 0 ? `${docCount} document${docCount === 1 ? '' : 's'} to review` : 'No documents uploaded yet'}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Button variant="secondary" size="small" disabled={busy} onClick={() => setDocsFor(w)}>Documents ({docCount})</Button>
                    <Button variant="secondary" size="small" disabled={busy} onClick={() => setForm({ name: w.name, phone: w.phone ?? '', edit: Boolean(w.phone), is_active: w.is_active, password: '' })}>Edit &amp; password</Button>
                    <Button size="small" disabled={busy || !w.phone} onClick={() => approveWasher(w)}>Approve</Button>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {stats.pendingWithdrawals > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-status-yellow-background px-4 py-3 text-body-medium text-status-yellow-text" role="alert">
          <span>
            <strong>{stats.pendingWithdrawals} withdrawal request{stats.pendingWithdrawals === 1 ? '' : 's'} pending</strong>
            {' '}· {rupees(stats.pendingAmount)} waiting to be paid.
          </span>
          <Button variant="secondary" size="small" onClick={() => navigate('/washer-wallet')}>Review withdrawals</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="max-w-md flex-1">
          <InputBase value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, phone or city…" aria-label="Search washers" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter washers">
          {([
            { id: 'all', label: 'All' },
            { id: 'requests', label: `New requests${stats.newRequests ? ` (${stats.newRequests})` : ''}` },
            { id: 'on-duty', label: 'On duty' },
            { id: 'off-duty', label: 'Off duty' },
            { id: 'switched-off', label: 'Switched off' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full border px-3.5 py-2 text-body-2-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring ${
                filter === f.id
                  ? 'border-border-button-active bg-button-primary text-text-white'
                  : 'border-border-button-default bg-background-primary-default text-text-secondary hover:text-text-primary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text">
          <span>{error}</span><Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      {!washers && !error && <p className="text-text-secondary">Loading…</p>}
      {washers?.length === 0 && <p className={card}>No washers yet. Add the first one.</p>}
      {washers && washers.length > 0 && visible.length === 0 && <p className={card}>No washer matches your search.</p>}

      <ul className="flex flex-col gap-3">
        {pagedVisible.map((w) => (
          <li key={w.id} className={`${card} flex flex-wrap items-center gap-3`}>
            <Avatar size="md" src={w.photo_url ?? undefined} initials={w.name.slice(0, 1).toUpperCase()} alt="" />
            <span className="min-w-48 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-body-medium font-semibold text-text-primary">{w.name}</span>
                {w.upi_id && <Chip variant="caption" color="neutral">UPI linked</Chip>}
              </span>
              <span className="block text-body-2-medium text-text-secondary">
                {w.phone ?? 'No phone number'}
                {w.city ? ` · ${w.city}` : ''}
                {w.last_seen_at ? ` · last seen ${new Date(w.last_seen_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                {w.created_at ? ` · joined ${new Date(w.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}` : ''}
              </span>
              <span className="block text-body-2-medium text-text-secondary">
                {(activeJobsById.get(w.id) ?? 0)} active job{(activeJobsById.get(w.id) ?? 0) === 1 ? '' : 's'} · wallet {rupees(balanceById.get(w.id) ?? 0)}
              </span>
            </span>
            <Chip variant="caption" color={isNewRequest(w) ? 'yellow' : !w.is_active ? 'rose' : w.on_duty ? 'lime' : 'neutral'}>
              {isNewRequest(w) ? 'New request' : !w.is_active ? 'Switched off' : w.on_duty ? 'On duty' : 'Off duty'}
            </Chip>
            <span className="flex flex-wrap gap-1.5">
              <Button variant="secondary" size="small" disabled={busy} onClick={() => setDocsFor(w)}>Documents ({docCountById.get(w.id) ?? 0})</Button>
              <Button variant="secondary" size="small" disabled={busy || !w.is_active} onClick={() => { setAssignFor(w.id); setAssignBooking('') }}>Assign job</Button>
              <Button variant="secondary" size="small" disabled={busy} onClick={() => setForm({ name: w.name, phone: w.phone ?? '', edit: Boolean(w.phone), is_active: w.is_active, password: '' })}>Edit</Button>
              <Button variant="secondary" size="small" disabled={busy || !w.phone} onClick={() => switchActive(w)}>{w.is_active ? 'Switch off' : 'Switch on'}</Button>
            </span>
          </li>
        ))}
      </ul>

      {totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-4 px-2 pt-2 sm:flex-row">
          <span className="text-body-2-medium text-text-secondary">
            Showing {(effectivePage - 1) * WASHERS_PER_PAGE + 1}–{Math.min(effectivePage * WASHERS_PER_PAGE, visible.length)} of {visible.length} washers
          </span>
          <Pagination page={effectivePage} totalPages={totalPages} onChange={setPage} aria-label="Washers pages" />
        </div>
      )}

      {assignFor && (
        <div className={`${card} flex flex-wrap items-end gap-3`} role="region" aria-label="Assign a job">
          <label className="flex min-w-64 flex-1 flex-col gap-1.5 text-body-medium">Booking to assign
            <select
              className="h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              value={assignBooking}
              onChange={(e) => setAssignBooking(e.target.value)}
            >
              <option value="">Select booking</option>
              {openBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.display_id ?? b.id.slice(0, 8)} · {b.booking_date} {b.booking_time} · {b.customers?.name ?? ''}
                </option>
              ))}
            </select>
          </label>
          <Button size="small" disabled={busy || !assignBooking} onClick={doAssign}>Assign job</Button>
          <Button variant="secondary" size="small" disabled={busy} onClick={() => { setAssignFor(null); setAssignBooking('') }}>Cancel</Button>
          {openBookings.length === 0 && <span className="text-body-2-medium text-text-secondary">No open bookings right now.</span>}
        </div>
      )}

      <h2 className="text-title-3-semibold text-text-primary">Day off</h2>
      {washers && leaves.length === 0 && <p className="text-body-regular text-text-secondary">No requests.</p>}
      <ul className="flex flex-col gap-3">
        {leaves.map((l) => (
          <li key={`${l.washer_id}-${l.leave_date}`} className={`${card} flex flex-wrap items-center gap-3`}>
            <span className="min-w-48 flex-1 text-body-medium text-text-primary">{l.staff?.name ?? 'Washer'} · {l.leave_date}{l.reason && ` · ${l.reason}`}</span>
            <Chip variant="caption" color={l.status === 'approved' ? 'lime' : l.status === 'declined' ? 'rose' : 'yellow'}>{l.status}</Chip>
            {l.status === 'requested' && (
              <>
                <Button size="small" disabled={busy} onClick={() => run(() => washerService.answerLeave(l.washer_id, l.leave_date, true), 'Day off approved')}>Approve</Button>
                <Button variant="secondary" size="small" disabled={busy} onClick={() => run(() => washerService.answerLeave(l.washer_id, l.leave_date, false), 'Day off declined')}>Decline</Button>
              </>
            )}
          </li>
        ))}
      </ul>

      {washers && washers.length > 0 && <WasherMessage washers={washers} />}
      {washers && <WasherMoney washers={washers} />}

      <Modal
        isOpen={!!form} onClose={() => setForm(null)} title={form?.edit ? 'Edit washer' : 'Add washer'}
        footer={form && (
          <Button disabled={busy || form.name.trim().length < 2 || (form.edit ? form.password.length > 0 && form.password.length < 8 : form.password.length < 8)} onClick={() => run(() => washerService.saveWasher({ name: form.name.trim(), phone: form.phone, is_active: form.is_active, ...(form.password && { password: form.password }) }), 'Washer saved')}>Save</Button>
        )}
      >
        {form && (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-body-medium">Name
              <InputBase value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-body-medium">ID: mobile number
              <InputBase value={form.phone} type="tel" inputMode="tel" disabled={form.edit} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-body-medium">{form.edit ? 'New password (empty keeps the old one)' : 'Password'}
              <InputBase value={form.password} type="password" autoComplete="new-password" maxLength={72} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <span className="text-body-2-medium text-text-secondary">8 characters or more. Give the ID and this password to the washer; there is no other login. It cannot be read later, only changed.</span>
            </label>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={!!docsFor} onClose={() => setDocsFor(null)}
        title={docsFor ? `${docsFor.name} — documents` : 'Documents'}
      >
        <div className="flex flex-col gap-3">
          {docsFor && (docsByWasher.get(docsFor.id) ?? []).length === 0 && (
            <p className="text-body-regular text-text-secondary">No documents uploaded yet.</p>
          )}
          <ul className="flex flex-col gap-3">
            {(docsFor ? docsByWasher.get(docsFor.id) ?? [] : []).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border-button-default bg-background-primary-default p-3">
                <span className="min-w-40 flex-1">
                  <span className="block text-body-medium text-text-primary">{DOCUMENT_NAMES[d.doc_type] ?? d.doc_type.replace(/_/g, ' ')}</span>
                  <span className="block text-body-2-medium text-text-secondary">
                    {new Date(d.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    {d.file_name ? ` · ${d.file_name}` : ''}
                  </span>
                </span>
                <Chip variant="caption" color={d.status === 'approved' ? 'lime' : d.status === 'rejected' ? 'rose' : 'yellow'}>{d.status.replace(/_/g, ' ')}</Chip>
                <Button variant="secondary" size="small" onClick={() => viewDoc(d)}>View</Button>
              </li>
            ))}
          </ul>
        </div>
      </Modal>

      <Modal
        isOpen={!!credentials} onClose={() => setCredentials(null)} title="Washer approved — login details"
        footer={credentials && (
          <>
            <Button variant="secondary" size="small" onClick={copyCredentials}>Copy details</Button>
            <Button size="small" onClick={() => setCredentials(null)}>Done</Button>
          </>
        )}
      >
        {credentials && (
          <div className="flex flex-col gap-3">
            <p className="text-body-regular text-text-secondary">
              {credentials.name} can now log in to the RWash Partner app. Give them these details — the password is shown only once and cannot be read later.
            </p>
            <div className="rounded-2xl border border-border-button-default bg-background-primary-default p-4">
              <span className="block text-body-2-medium text-text-secondary">ID (mobile number)</span>
              <span className="block text-title-3-semibold text-text-primary" dir="ltr">{credentials.phone}</span>
              <span className="mt-3 block text-body-2-medium text-text-secondary">Password</span>
              <span className="block break-all text-title-3-semibold text-text-primary" dir="ltr">{credentials.password}</span>
            </div>
          </div>
        )}
      </Modal>

      <DocumentViewer
        isOpen={viewer.loading || !!viewer.url || !!viewer.error}
        onClose={() => setViewer({ title: '', url: null, loading: false, error: null })}
        title={viewer.title}
        url={viewer.url}
        loading={viewer.loading}
        error={viewer.error}
      />
    </div>
  )
}
