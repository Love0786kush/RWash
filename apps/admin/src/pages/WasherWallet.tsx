import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { InputBase } from '@/components/base/input/input'
import { rupees, toPaise, washerError, washerService, type WalletBalance, type WalletTx, type Washer, type Withdrawal } from '../services/washerService'

const card = 'rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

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
  const pendingAmount = pending.reduce((s, w) => s + Number(w.amount_paise || 0), 0)

  const statCards = [
    { label: 'Wallet payable', value: rupees(totalAvailable) },
    { label: 'Total earned', value: rupees(totalEarned) },
    { label: 'Total withdrawn', value: rupees(totalWithdrawn) },
    { label: 'Pending withdrawals', value: String(pending.length) },
  ]

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title-1-semibold text-text-primary">Washer Wallet</h1>
          <p className="text-body-regular text-text-secondary">Balances, withdrawals and income for every washer.</p>
        </div>
        <Button variant="secondary" onClick={load}>Refresh</Button>
      </div>

      <div className="flex flex-wrap gap-3">
        {statCards.map((s) => (
          <div key={s.label} className={`${card} min-w-36 flex-1`}>
            <span className="block text-body-2-medium text-text-secondary">{s.label}</span>
            <span className="block text-title-2-semibold text-text-primary">{s.value}</span>
          </div>
        ))}
      </div>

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
        <ul className="flex flex-col gap-3">
          {withdrawals.map((w) => (
            <li key={w.id} className={`${card} flex flex-wrap items-center gap-3`}>
              <span className="min-w-48 flex-1">
                <span className="block text-body-medium text-text-primary">{w.staff?.name ?? 'Washer'} · {rupees(w.amount_paise)}</span>
                <span className="block break-all text-body-2-medium text-text-secondary">
                  {[w.upi_id && `UPI ${w.upi_id}`, w.account_number && `${w.account_name ?? ''} ${w.account_number} ${w.ifsc ?? ''}`].filter(Boolean).join(' · ')}
                </span>
              </span>
              <Chip variant="caption" color={w.status === 'approved' ? 'lime' : 'yellow'}>{w.status}</Chip>
              {w.status === 'pending' && <Button size="small" disabled={busy} onClick={() => run(() => washerService.answerWithdrawal(w.id, 'approved', ''), 'Request approved')}>Approve</Button>}
              {w.status === 'approved' && <Button size="small" disabled={busy} onClick={() => markPaid(w)}>Mark as paid</Button>}
              <Button variant="secondary" size="small" disabled={busy} onClick={() => refuse((r) => washerService.answerWithdrawal(w.id, 'rejected', r), 'Request rejected')}>Reject</Button>
            </li>
          ))}
        </ul>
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
