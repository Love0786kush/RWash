import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { WasherMessage } from '../components/WasherMessage'
import { WasherMoney } from '../components/WasherMoney'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { InputBase } from '@/components/base/input/input'
import { washerError, washerService, type Washer, type WasherLeave } from '../services/washerService'

const card = 'rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

export const Washers: React.FC = () => {
  const { showToast } = useToast()
  const [washers, setWashers] = useState<Washer[] | null>(null)
  const [leaves, setLeaves] = useState<WasherLeave[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // The number is the washer's login, so it cannot change here.
  const [form, setForm] = useState<{ name: string; phone: string; edit: boolean; is_active: boolean; password: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const [w, l] = await Promise.all([washerService.washers(), washerService.leaves()])
      setWashers(w); setLeaves(l); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    return washerService.watch('washers-page', ['washer_leaves', 'job_assignments'], load)
  }, [load])

  const run = async (action: () => Promise<unknown>, done: string): Promise<void> => {
    setBusy(true)
    try {
      await action()
      showToast(done, 'success')
      setForm(null)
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

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title-1-semibold text-text-primary">Washers</h1>
          <p className="text-body-regular text-text-secondary">People who can log in to the RWash Partner app.</p>
        </div>
        <Button onClick={() => setForm({ name: '', phone: '', edit: false, is_active: true, password: '' })}>Add washer</Button>
      </div>
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text">
          {error}<Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      {!washers && !error && <p className="text-text-secondary">Loading…</p>}
      {washers?.length === 0 && <p className={card}>No washers yet. Add the first one.</p>}
      <ul className="flex flex-col gap-3">
        {washers?.map((w) => (
          <li key={w.id} className={`${card} flex flex-wrap items-center gap-3`}>
            <span className="min-w-48 flex-1">
              <span className="block text-body-medium text-text-primary">{w.name}</span>
              <span className="block text-body-2-medium text-text-secondary">{w.phone ?? 'No phone number'}</span>
            </span>
            <Chip variant="caption" color={!w.is_active ? 'rose' : w.on_duty ? 'lime' : 'neutral'}>
              {!w.is_active ? 'Switched off' : w.on_duty ? 'On duty' : 'Off duty'}
            </Chip>
            <Button variant="secondary" size="small" disabled={busy} onClick={() => setForm({ name: w.name, phone: w.phone ?? '', edit: Boolean(w.phone), is_active: w.is_active, password: '' })}>Edit</Button>
            <Button variant="secondary" size="small" disabled={busy || !w.phone} onClick={() => switchActive(w)}>{w.is_active ? 'Switch off' : 'Switch on'}</Button>
          </li>
        ))}
      </ul>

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
    </div>
  )
}
