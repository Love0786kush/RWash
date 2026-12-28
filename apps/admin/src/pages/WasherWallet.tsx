import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { InputBase } from '@/components/base/input/input'
import { Avatar } from '@/components/base/avatar/avatar'
import { StatCards, type Stat } from '@/components/application/dashboard/stat-cards'
import { Pagination } from '@/components/base/pagination/pagination'
import { RiCalendarLine, RiMoneyRupeeCircleLine, RiRefund2Fill, RiWalletLine } from '@remixicon/react'
import { rupees, toPaise, washerError, washerService, type WalletBalance, type WalletTx, type Washer, type Withdrawal } from '../services/washerService'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

/**
 * Washer wallet — cards first (money at a glance), then sections:
 * balances, withdraw requests, income settings + manual entry, recent entries.
 * This page moves no money by itself — approvals/marks go through the existing RPCs.
 */
export const WasherWallet: React.FC = () => {
  const { showToast } = useToast()
  const [balances, setBalances] = useState<WalletBalance[]>([])
  const [history, setHistory] = useState<WalletTx[]>([])
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [washers, setWashers] = useState<Washer[]>([])
  const [percent, setPercent] = useState<number | null>(null)
  const [percentText, setPercentText] = useState('')
  const [income, setIncome] = useState({ washer: '', amount: '', note: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [historyPage, setHistoryPage] = useState(1)

  const load = useCallback(async () => {
    try {
      const [b, h, w, ws, p] = await Promise.all([
        washerService.walletBalances(),
        washerService.walletHistory(),
        washerService.withdrawals(),
        washerService.washers(),
        washerService.payPercent(),
      ])
      setBalances(b); setHistory(h); setWithdrawals(w); setWashers(ws)
      setPercent(p); setPercentText(p === null ? '' : String(p))
      setError(''); setLoaded(true)
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    return washerService.watch('washer-wallet-live', ['wallet_transactions', 'withdrawal_requests'], load)
  }, [load])

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await action()
      showToast(done, 'success')
      setIncome({ washer: '', amount: '', note: '' })
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    await load()
    setBusy(false)
  }

  const refuse = (send: (reason: string) => Promise<unknown>, done: string) => {
    const reason = window.prompt('Reason (the washer will see it)')?.trim()
    if (reason) run(() => send(reason), done)
  }
  const markPaid = (w: Withdrawal) => {
    const note = window.prompt(`Have you already sent ${rupees(w.amount_paise)} to ${w.staff?.name ?? 'the washer'}? Enter the UPI/bank reference.`)?.trim()
    if (note) run(() => washerService.answerWithdrawal(w.id, 'paid', note), 'Marked as paid')
  }

  const paise = toPaise(income.amount)
  const newPercent = percentText.trim() === '' ? null : Number(percentText)
  const percentOk = newPercent === null || (newPercent >= 0 && newPercent <= 100)
  const byId = new Map(washers.map((w) => [w.id, w]))

  const totalAvailable = balances.reduce((s, b) => s + Number(b.available_paise || 0), 0)
  const totalEarned = balances.reduce((s, b) => s + Number(b.earned_paise || 0), 0)
  const totalWithdrawn = balances.reduce((s, b) => s + Number(b.withdrawn_paise || 0), 0)
  const pending = withdrawals.filter((w) => w.status === 'pending')
  const approved = withdrawals.filter((w) => w.status === 'approved')
  const pendingAmount = pending.reduce((s, w) => s + Number(w.amount_paise || 0), 0)

  const HISTORY_PER_PAGE = 10
  const historyTotalPages = Math.max(1, Math.ceil(history.length / HISTORY_PER_PAGE))
  const effectiveHistoryPage = Math.min(historyPage, historyTotalPages)
  const pagedHistory = history.slice((effectiveHistoryPage - 1) * HISTORY_PER_PAGE, effectiveHistoryPage * HISTORY_PER_PAGE)

  const statItems: Stat[] = [
    { icon: RiWalletLine, label: 'Wallet payable', value: rupees(totalAvailable), delta: `${pending.length} pending payout`, deltaColor: pending.length > 0 ? 'rose' : 'lime', tone: 'purple', caption: 'Available with washers', hint: 'Total available balance across washer wallets, ready to withdraw.' },
    { icon: RiMoneyRupeeCircleLine, label: 'Total earned', value: rupees(totalEarned), delta: `${balances.length} washers`, deltaColor: 'lime', tone: 'blue', caption: 'Lifetime washer income', hint: 'Everything washers have earned from jobs and manual income.' },
    { icon: RiRefund2Fill, label: 'Total withdrawn', value: rupees(totalWithdrawn), delta: 'Paid out', deltaColor: 'neutral', tone: 'emerald', caption: 'Already sent to washers', hint: 'Withdrawals already marked as paid.' },
    { icon: RiCalendarLine, label: 'Pending withdrawals', value: String(pending.length), delta: rupees(pendingAmount), deltaColor: pending.length > 0 ? 'rose' : 'lime', tone: 'orange', caption: 'Waiting your action', hint: 'Withdrawal requests still waiting for approval below.' },
  ]

  const withdrawalRow = (w: Withdrawal) => (
    <li key={w.id} className={`${card} flex flex-wrap items-center gap-3`}>
      <Avatar size="md" src={byId.get(w.staff_id)?.photo_url ?? undefined} initials={(w.staff?.name ?? 'W').slice(0, 1).toUpperCase()} alt="" />
      <span className="min-w-48 flex-1">
        <span className="block text-body-medium font-semibold text-text-primary">{w.staff?.name ?? 'Washer'}</span>
        <span className="block break-all text-body-2-medium text-text-secondary">
          {[w.upi_id && `UPI ${w.upi_id}`, w.account_number && `${w.account_name ?? ''} ${w.account_number} ${w.ifsc ?? ''}`].filter(Boolean).join(' · ') || 'No payout details saved'}
        </span>
        <span className="block text-body-2-medium text-text-secondary">
          Requested {new Date(w.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
      </span>
      <span className="shrink-0 text-end">
        <span className="block text-body-2-medium text-text-secondary">Amount</span>
        <span className="block text-title-2-semibold tabular-nums text-text-primary">{rupees(w.amount_paise)}</span>
      </span>
      <Chip variant="caption" color={w.status === 'approved' ? 'lime' : 'yellow'}>{w.status}</Chip>
      {w.status === 'pending' && <Button size="small" disabled={busy} onClick={() => run(() => washerService.answerWithdrawal(w.id, 'approved', ''), 'Request approved')}>Approve</Button>}
      {w.status === 'approved' && <Button size="small" disabled={busy} onClick={() => markPaid(w)}>Mark as paid</Button>}
      <Button variant="secondary" size="small" disabled={busy} onClick={() => refuse((r) => washerService.answerWithdrawal(w.id, 'rejected', r), 'Request rejected')}>Reject</Button>
    </li>
  )

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Partnership</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Washer Wallet</h1>
          <p className="mt-1 text-body-regular text-text-secondary">Balances, withdrawals and income for every washer.</p>
        </div>
        <Button variant="secondary" onClick={load}>Refresh</Button>
      </div>

      <StatCards variant="footer" stats={statItems} columns={4} />

      {pending.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-status-yellow-background px-4 py-3 text-body-medium text-status-yellow-text" role="alert">
          <span>
            <strong>{pending.length} withdrawal request{pending.length === 1 ? '' : 's'} pending</strong>
            {' '}· {rupees(pendingAmount)} waiting to be paid below.
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text">
          <span>{error}</span><Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Balances by washer</h2>
        {loaded && balances.length === 0 && <p className="text-body-regular text-text-secondary">No wallet balance yet. Finished jobs add income here.</p>}
        <ul className="flex flex-col gap-3">
          {balances.map((b) => (
            <li key={b.staff_id} className={`${card} flex flex-wrap items-center gap-3`}>
              <Avatar size="md" src={byId.get(b.staff_id)?.photo_url ?? undefined} initials={(byId.get(b.staff_id)?.name ?? 'W').slice(0, 1).toUpperCase()} alt="" />
              <span className="min-w-48 flex-1">
                <span className="block text-body-medium text-text-primary">{byId.get(b.staff_id)?.name ?? 'Washer'}</span>
                <span className="block text-body-2-medium text-text-secondary">
                  Available {rupees(Number(b.available_paise))} · Earned {rupees(Number(b.earned_paise))} · Withdrawn {rupees(Number(b.withdrawn_paise))}
                </span>
              </span>
              <Chip variant="caption" color={Number(b.available_paise) > 0 ? 'lime' : 'neutral'}>
                {Number(b.available_paise) > 0 ? 'Payable' : 'Empty'}
              </Chip>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Withdraw requests</h2>
        {loaded && withdrawals.length === 0 && <p className="text-body-regular text-text-secondary">No requests.</p>}
        {pending.length > 0 && (
          <>
            <h3 className="text-body-medium text-text-secondary">Waiting your action ({pending.length})</h3>
            <ul className="flex flex-col gap-3">{pending.map(withdrawalRow)}</ul>
          </>
        )}
        {approved.length > 0 && (
          <>
            <h3 className="text-body-medium text-text-secondary">Approved — payment pending ({approved.length})</h3>
            <ul className="flex flex-col gap-3">{approved.map(withdrawalRow)}</ul>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Washer income</h2>
        <div className={card}>
          <label className="flex flex-1 flex-col gap-1.5 text-body-medium">Washer share of the booking total, in %
            <InputBase value={percentText} inputMode="decimal" placeholder="Not set" onChange={(e) => setPercentText(e.target.value)} />
            <span className="text-body-2-medium text-text-secondary">
              {percent === null ? 'Not set: finished jobs add no income. You can add it by hand below.' : `Each job finished from now on adds ${percent}% of its total.`}
            </span>
          </label>
          <Button size="small" disabled={busy || !loaded || !percentOk || newPercent === percent} onClick={() => run(() => washerService.savePayPercent(newPercent), 'Share saved')}>Save</Button>
        </div>
        <div className={card}>
          <label className="flex flex-col gap-1.5 text-body-medium">Washer
            <select
              className="h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              value={income.washer}
              onChange={(e) => setIncome({ ...income, washer: e.target.value })}
            >
              <option value="">Select</option>
              {washers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-body-medium">Amount in ₹ (minus to take back)
            <InputBase value={income.amount} inputMode="decimal" onChange={(e) => setIncome({ ...income, amount: e.target.value })} />
          </label>
          <label className="flex flex-1 flex-col gap-1.5 text-body-medium">Note
            <InputBase value={income.note} maxLength={200} onChange={(e) => setIncome({ ...income, note: e.target.value })} />
          </label>
          <Button size="small" disabled={busy || !income.washer || !paise || !income.note.trim()} onClick={() => run(() => washerService.addIncome(income.washer, paise, income.note), 'Income added')}>Add income</Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Recent wallet entries</h2>
        {loaded && history.length === 0 && <p className="text-body-regular text-text-secondary">No entries yet.</p>}
        <ul className="flex flex-col gap-3">
          {pagedHistory.map((tx) => (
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
        {historyTotalPages > 1 && (
          <div className="flex flex-col items-center justify-between gap-4 px-2 pt-2 sm:flex-row">
            <span className="text-body-2-medium text-text-secondary">
              Showing {(effectiveHistoryPage - 1) * HISTORY_PER_PAGE + 1}–{Math.min(effectiveHistoryPage * HISTORY_PER_PAGE, history.length)} of {history.length} entries
            </span>
            <Pagination page={effectiveHistoryPage} totalPages={historyTotalPages} onChange={setHistoryPage} aria-label="Wallet history pages" />
          </div>
        )}
      </section>
    </div>
  )
}
