import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { Avatar } from '@/components/base/avatar/avatar'
import { StatCards, type Stat } from '@/components/application/dashboard/stat-cards'
import {
  RiCalendarCheckLine,
  RiCalendarLine,
  RiErrorWarningLine,
  RiFileShieldLine,
  RiGroupLine,
  RiUserStarLine,
  RiWalletLine,
} from '@remixicon/react'
import {
  failedOffers,
  rupees,
  washerError,
  washerService,
  type Assignment,
  type JobIssue,
  type WalletBalance,
  type WalletTx,
  type Washer,
  type WasherDocument,
  type WasherLeave,
  type Withdrawal,
} from '../services/washerService'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

/**
 * Washer-mode dashboard ('/' route par, Admin mode ke dashboard se alag):
 * team duty, active jobs, pending requests aur wallet ek nazar me.
 */
export const WasherDashboard: React.FC = () => {
  const navigate = useNavigate()
  const [washers, setWashers] = useState<Washer[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [balances, setBalances] = useState<WalletBalance[]>([])
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [docs, setDocs] = useState<WasherDocument[]>([])
  const [leaves, setLeaves] = useState<WasherLeave[]>([])
  const [issues, setIssues] = useState<JobIssue[]>([])
  const [failedCount, setFailedCount] = useState(0)
  const [history, setHistory] = useState<WalletTx[]>([])
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async () => {
    try {
      const [w, a, b, wd, dc, lv, is, offers, hist] = await Promise.all([
        washerService.washers(),
        washerService.assignments(),
        washerService.walletBalances(),
        washerService.withdrawals(),
        washerService.documents(),
        washerService.leaves(),
        washerService.openIssues(),
        washerService.recentOffers(),
        washerService.walletHistory(),
      ])
      setWashers(w); setAssignments(a); setBalances(b); setWithdrawals(wd)
      setDocs(dc); setLeaves(lv); setIssues(is)
      setFailedCount(failedOffers(offers).length)
      setHistory(hist.slice(0, 5))
      setError(''); setLoaded(true)
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    return washerService.watch(
      'washer-dashboard-page',
      ['staff', 'staff_documents', 'washer_leaves', 'job_assignments', 'job_offers', 'job_issues', 'wallet_transactions', 'withdrawal_requests'],
      load,
    )
  }, [load])

  const balanceById = useMemo(() => new Map(balances.map((b) => [b.staff_id, Number(b.available_paise || 0)])), [balances])
  const jobsById = useMemo(() => {
    const map = new Map<string, number>()
    for (const a of assignments) {
      if (!['no_show', 'cancelled', 'done', 'completed'].includes(a.stage)) {
        map.set(a.washer_id, (map.get(a.washer_id) ?? 0) + 1)
      }
    }
    return map
  }, [assignments])
  const docCountById = useMemo(() => {
    const map = new Map<string, number>()
    for (const d of docs) map.set(d.staff_id, (map.get(d.staff_id) ?? 0) + 1)
    return map
  }, [docs])

  const activeJobs = assignments.filter((a) => !['no_show', 'cancelled', 'done', 'completed'].includes(a.stage)).length
  const onDuty = washers.filter((w) => w.is_active && w.on_duty).length
  const walletTotal = balances.reduce((s, b) => s + Number(b.available_paise || 0), 0)
  const newRequests = washers.filter((w) => !w.is_active && w.source !== 'office').length
  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending')
  const pendingWithdrawalAmt = pendingWithdrawals.reduce((s, w) => s + Number(w.amount_paise || 0), 0)
  const pendingDocs = docs.filter((d) => d.status === 'uploaded' || d.status === 'pending_review').length
  const requestedLeaves = leaves.filter((l) => l.status === 'requested').length

  const attention: { label: string; detail: string; action: string; path: string; icon: React.ReactNode }[] = [
    ...(newRequests > 0 ? [{ label: 'New washer requests', detail: `${newRequests} washer${newRequests === 1 ? '' : 's'} waiting for approval`, action: 'Review washers', path: '/washers', icon: <RiUserStarLine className="size-5" aria-hidden /> }] : []),
    ...(pendingDocs > 0 ? [{ label: 'Documents to review', detail: `${pendingDocs} document${pendingDocs === 1 ? '' : 's'} waiting`, action: 'Review documents', path: '/washer-documents', icon: <RiFileShieldLine className="size-5" aria-hidden /> }] : []),
    ...(pendingWithdrawals.length > 0 ? [{ label: 'Withdrawal requests', detail: `${rupees(pendingWithdrawalAmt)} waiting to be paid`, action: 'Open wallet', path: '/washer-wallet', icon: <RiWalletLine className="size-5" aria-hidden /> }] : []),
    ...(requestedLeaves > 0 ? [{ label: 'Day-off requests', detail: `${requestedLeaves} requested`, action: 'Review requests', path: '/washers', icon: <RiCalendarLine className="size-5" aria-hidden /> }] : []),
    ...(failedCount > 0 ? [{ label: 'Jobs without a washer', detail: `${failedCount} offer${failedCount === 1 ? '' : 's'} got no answer`, action: 'Open bookings', path: '/bookings', icon: <RiCalendarCheckLine className="size-5" aria-hidden /> }] : []),
    ...(issues.length > 0 ? [{ label: 'Washer job problems', detail: `${issues.length} open`, action: 'Open bookings', path: '/bookings', icon: <RiErrorWarningLine className="size-5" aria-hidden /> }] : []),
  ]

  // Admin dashboard wale footer stat cards — wahi rangin icon-tile style.
  const activeWasherCount = washers.filter((w) => w.is_active).length
  const statItems: Stat[] = [
    { icon: RiGroupLine, label: 'Total washers', value: String(washers.length), delta: `${activeWasherCount} active`, deltaColor: activeWasherCount > 0 ? 'lime' : 'neutral', tone: 'blue', caption: 'Partner team size', hint: 'Total washers in the RWash Partner team, including self-signup requests.' },
    { icon: RiUserStarLine, label: 'On duty now', value: String(onDuty), delta: `${washers.length - onDuty} off duty`, deltaColor: 'neutral', tone: 'emerald', caption: 'Ready for jobs', hint: 'Washers currently switched on and on duty.' },
    { icon: RiCalendarCheckLine, label: 'Active jobs', value: String(activeJobs), delta: `${activeJobs} live`, deltaColor: activeJobs > 0 ? 'lime' : 'neutral', tone: 'orange', caption: 'Jobs in progress', hint: 'Assigned jobs that have not finished or been cancelled yet.' },
    { icon: RiWalletLine, label: 'Wallet payable', value: rupees(walletTotal), delta: `${pendingWithdrawals.length} pending payout`, deltaColor: pendingWithdrawals.length > 0 ? 'rose' : 'lime', tone: 'purple', caption: 'Waiting to pay washers', hint: 'Total available balance across washer wallets, ready to withdraw.' },
  ]

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Washer workspace</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Washer Dashboard</h1>
          <p className="mt-1 text-body-regular text-text-secondary">Team duty, jobs, pending requests and wallet — at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => navigate('/washer-map')}>Live map</Button>
          <Button variant="secondary" onClick={() => navigate('/washer-wallet')}>Wallet &amp; withdrawals</Button>
          <Button onClick={() => navigate('/washers')}>All washers</Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-3xl bg-status-rose-background p-4 text-status-rose-text">
          <span>{error}</span><Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}

      <StatCards variant="footer" stats={statItems} columns={4} />

      <section className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Needs attention</h2>
        {loaded && attention.length === 0 && (
          <p className={card}>All clear — nothing pending for the washer team right now.</p>
        )}
        <ul className="flex flex-col gap-3">
          {attention.map((a) => (
            <li key={a.label} className={`${card} flex flex-wrap items-center gap-3`}>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary">
                {a.icon}
              </span>
              <span className="min-w-48 flex-1">
                <span className="block text-body-medium font-semibold text-text-primary">{a.label}</span>
                <span className="block text-body-2-medium text-text-secondary">{a.detail}</span>
              </span>
              <Button variant="secondary" size="small" onClick={() => navigate(a.path)}>{a.action}</Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-title-3-semibold text-text-primary">Washer team</h2>
          <Button variant="secondary" size="small" onClick={() => navigate('/washers')}>Manage washers</Button>
        </div>
        {loaded && washers.length === 0 && <p className="text-body-regular text-text-secondary">No washers yet. Add the first one from the Washers page.</p>}
        <ul className="flex flex-col gap-3">
          {washers.slice(0, 5).map((w) => (
            <li key={w.id} className={`${card} flex flex-wrap items-center gap-3`}>
              <Avatar size="md" src={w.photo_url ?? undefined} initials={w.name.slice(0, 1).toUpperCase()} alt="" />
              <span className="min-w-48 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-body-medium font-semibold text-text-primary">{w.name}</span>
                  {w.upi_id && <Chip variant="caption" color="neutral">UPI linked</Chip>}
                  {!w.is_active && w.source !== 'office' && <Chip variant="caption" color="yellow">New request</Chip>}
                </span>
                <span className="block text-body-2-medium text-text-secondary">
                  {w.phone ?? 'No phone number'}
                  {w.city ? ` · ${w.city}` : ''}
                  {w.last_seen_at ? ` · last seen ${new Date(w.last_seen_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                </span>
                <span className="block text-body-2-medium text-text-secondary">
                  {(jobsById.get(w.id) ?? 0)} active job{(jobsById.get(w.id) ?? 0) === 1 ? '' : 's'} · wallet {rupees(balanceById.get(w.id) ?? 0)} · {docCountById.get(w.id) ?? 0} document{(docCountById.get(w.id) ?? 0) === 1 ? '' : 's'}
                </span>
              </span>
              <Chip variant="caption" color={!w.is_active ? 'rose' : w.on_duty ? 'lime' : 'neutral'}>
                {!w.is_active ? 'Switched off' : w.on_duty ? 'On duty' : 'Off duty'}
              </Chip>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-title-3-semibold text-text-primary">Recent wallet entries</h2>
          <Button variant="secondary" size="small" onClick={() => navigate('/washer-wallet')}>Open wallet</Button>
        </div>
        {loaded && history.length === 0 && <p className="text-body-regular text-text-secondary">No wallet entries yet.</p>}
        <ul className="flex flex-col gap-3">
          {history.map((tx) => (
            <li key={tx.id} className={`${card} flex flex-wrap items-center gap-3`}>
              <span className="min-w-48 flex-1">
                <span className="block text-body-medium text-text-primary">
                  {tx.staff?.name ?? 'Washer'} · {tx.type.replace(/_/g, ' ')} · {rupees(tx.amount_paise)}
                </span>
                <span className="block break-words text-body-2-medium text-text-secondary">
                  {new Date(tx.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  {tx.note && ` · ${tx.note}`}
                </span>
              </span>
              <Chip variant="caption" color={tx.status === 'paid' || tx.status === 'completed' ? 'lime' : 'yellow'}>{tx.status}</Chip>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
