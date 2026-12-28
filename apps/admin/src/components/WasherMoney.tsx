import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { InputBase } from '@/components/base/input/input'
import { DOCUMENT_NAMES, rupees, toPaise, washerError, washerService, type Washer, type WasherDocument, type Withdrawal } from '../services/washerService'
import { DocumentViewer } from './DocumentViewer'

const card = 'rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xs flex flex-wrap items-center gap-3'

/** Documents to check, withdrawal requests, and income of washers. This page moves no money by itself. */
export const WasherMoney: React.FC<{ washers: Washer[] }> = ({ washers }) => {
  const { showToast } = useToast()
  const [documents, setDocuments] = useState<WasherDocument[]>([])
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [percent, setPercent] = useState<number | null>(null)
  const [percentText, setPercentText] = useState('')
  const [income, setIncome] = useState({ washer: '', amount: '', note: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [viewer, setViewer] = useState<{ title: string; url: string | null; loading: boolean; error: string | null }>({ title: '', url: null, loading: false, error: null })

  const load = useCallback(async () => {
    try {
      const [d, w, p] = await Promise.all([washerService.documents(), washerService.withdrawals(), washerService.payPercent()])
      setDocuments(d); setWithdrawals(w); setPercent(p); setPercentText(p === null ? '' : String(p)); setError(''); setLoaded(true)
    } catch (e) {
      setError(washerError(e))
    }
  }, [])
  useEffect(() => { load() }, [load])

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

  const open = async (d: WasherDocument) => {
    const name = `${d.staff?.name ?? 'Washer'} · ${DOCUMENT_NAMES[d.doc_type] ?? d.doc_type}`
    setViewer({ title: name, url: null, loading: true, error: null })
    try {
      const url = await washerService.documentUrl(d.storage_path)
      setViewer({ title: name, url, loading: false, error: null })
    } catch (e) {
      setViewer({ title: name, url: null, loading: false, error: washerError(e) })
    }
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
  return (
    <>
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text">
          {error}<Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      <h2 className="text-title-3-semibold text-text-primary">Documents to check</h2>
      {loaded && documents.length === 0 && <p className="text-body-regular text-text-secondary">Nothing to check.</p>}
      <ul className="flex flex-col gap-3">
        {documents.map((d) => (
          <li key={d.id} className={card}>
            <span className="min-w-48 flex-1 text-body-medium text-text-primary">{d.staff?.name ?? 'Washer'} · {DOCUMENT_NAMES[d.doc_type] ?? d.doc_type}</span>
            <Button variant="secondary" size="small" onClick={() => open(d)}>View</Button>
            <Button size="small" disabled={busy} onClick={() => run(() => washerService.reviewDocument(d.id, true, ''), 'Document approved')}>Approve</Button>
            <Button variant="secondary" size="small" disabled={busy} onClick={() => refuse((r) => washerService.reviewDocument(d.id, false, r), 'Document rejected')}>Reject</Button>
          </li>
        ))}
      </ul>

      <h2 className="text-title-3-semibold text-text-primary">Withdraw requests</h2>
      {loaded && withdrawals.length === 0 && <p className="text-body-regular text-text-secondary">No requests.</p>}
      <ul className="flex flex-col gap-3">
        {withdrawals.map((w) => (
          <li key={w.id} className={card}>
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

      <h2 className="text-title-3-semibold text-text-primary">Washer income</h2>
      <div className={card}>
        <label className="flex flex-1 flex-col gap-1 text-body-medium">Washer share of the booking total, in %
          <InputBase value={percentText} inputMode="decimal" placeholder="Not set" onChange={(e) => setPercentText(e.target.value)} />
          <span className="text-body-2-medium text-text-secondary">
            {percent === null ? 'Not set: finished jobs add no income. You can add it by hand below.' : `Each job finished from now on adds ${percent}% of its total.`}
          </span>
        </label>
        <Button size="small" disabled={busy || !loaded || !percentOk || newPercent === percent} onClick={() => run(() => washerService.savePayPercent(newPercent), 'Share saved')}>Save</Button>
      </div>
      <div className={card}>
        <label className="flex flex-col gap-1 text-body-medium">Washer
          <select
            className="rounded-xl border border-border-button-default bg-background-primary-default p-2" value={income.washer}
            onChange={(e) => setIncome({ ...income, washer: e.target.value })}
          >
            <option value="">Select</option>
            {washers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-body-medium">Amount in ₹ (minus to take back)
          <InputBase value={income.amount} inputMode="decimal" onChange={(e) => setIncome({ ...income, amount: e.target.value })} />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-body-medium">Note
          <InputBase value={income.note} maxLength={200} onChange={(e) => setIncome({ ...income, note: e.target.value })} />
        </label>
        <Button size="small" disabled={busy || !income.washer || !paise || !income.note.trim()} onClick={() => run(() => washerService.addIncome(income.washer, paise, income.note), 'Income added')}>Add income</Button>
      </div>

      <DocumentViewer
        isOpen={viewer.loading || !!viewer.url || !!viewer.error}
        onClose={() => setViewer({ title: '', url: null, loading: false, error: null })}
        title={viewer.title}
        url={viewer.url}
        loading={viewer.loading}
        error={viewer.error}
      />
    </>
  )
}
