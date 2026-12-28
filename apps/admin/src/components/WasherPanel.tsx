import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Avatar } from '@/components/base/avatar/avatar'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { offerFailed, offerText, washerError, washerService, type JobOffer, type WasherChoice } from '../services/washerService'

/** Select a washer for one booking. The office always chooses; nothing is selected by itself. */
export const WasherPanel: React.FC<{ bookingId: string; status: string }> = ({ bookingId, status }) => {
  const { showToast } = useToast()
  const [washers, setWashers] = useState<WasherChoice[] | null>(null)
  const [offers, setOffers] = useState<JobOffer[]>([])
  const [current, setCurrent] = useState<{ stage: string; staff: { name: string } | null } | null>(null)
  const [error, setError] = useState('')
  const [chosen, setChosen] = useState<WasherChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const open = ['Confirmed', 'Accepted', 'Assigned'].includes(status)

  const load = useCallback(async () => {
    try {
      const [list, sent, job] = await Promise.all([
        washerService.choices(bookingId), washerService.offersFor(bookingId), washerService.assignmentFor(bookingId),
      ])
      setWashers(list); setOffers(sent); setCurrent(job); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [bookingId])

  useEffect(() => {
    load()
    return washerService.watch(`washer-panel-${bookingId}`, ['job_offers', 'job_assignments'], load)
  }, [bookingId, load])

  const latest = offers[0]
  const ringing = latest?.status === 'ringing' && Date.parse(latest.expires_at) > now
  useEffect(() => {
    if (latest?.status !== 'ringing') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [latest?.id, latest?.status])

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await action()
      showToast(done, 'success')
      setChosen(null)
      setNow(Date.now())
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    await load()
    setBusy(false)
  }

  const left = latest ? Math.max(0, Math.ceil((Date.parse(latest.expires_at) - now) / 1000)) : 0
  return (
    <section className="flex flex-col gap-3" aria-label="Washer">
      <h4 className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Washer</h4>
      {current && (
        <p className="text-body-medium text-text-primary">
          {current.staff?.name ?? 'Washer'} · {current.stage.replace(/_/g, ' ')}
        </p>
      )}
      {latest && (
        <div
          role="status"
          className={`rounded-2xl p-3 text-body-medium ${offerFailed(latest, now) ? 'bg-status-rose-background text-status-rose-text' : 'bg-background-secondary-default text-text-primary'}`}
        >
          {latest.staff?.name ?? 'Washer'}: {offerText(latest, now)}
          {ringing && <span className="ms-2 tabular-nums">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}
          {offerFailed(latest, now) && !current && <span className="ms-2">Select another washer.</span>}
        </div>
      )}
      {!open && status === 'Pending' && <p className="text-body-regular text-text-secondary">Confirm the booking first. Then you can send it to a washer.</p>}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 text-body-regular text-status-rose-text">
          {error}<Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      {open && !washers && !error && <p className="text-body-regular text-text-secondary">Loading washers…</p>}
      {open && washers?.length === 0 && <p className="text-body-regular text-text-secondary">No washers yet. Add one on the Washers page.</p>}
      {open && washers && washers.length > 0 && (
        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
          {washers.map((w) => {
            const blocked = w.busy || w.on_leave
            return (
              <li key={w.washer_id}>
                <button
                  type="button"
                  disabled={blocked || busy}
                  aria-pressed={chosen?.washer_id === w.washer_id}
                  onClick={() => setChosen(w)}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:opacity-50 ${chosen?.washer_id === w.washer_id ? 'border-text-primary' : 'border-border-button-default'}`}
                >
                  <Avatar size="md" src={w.photo_url ?? undefined} initials={w.name.slice(0, 1).toUpperCase()} alt="" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-medium text-text-primary">{w.name}</span>
                    <span className="block text-body-2-medium text-text-secondary">
                      {w.jobs_that_day} jobs that day
                      {w.last_seen_at && ` · seen ${new Date(w.last_seen_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}`}
                      {w.last_answer && ` · last answer: ${w.last_answer}`}
                    </span>
                  </span>
                  <Chip variant="caption" color={w.on_duty ? 'lime' : 'neutral'}>{w.on_duty ? 'On duty' : 'Off duty'}</Chip>
                  <Chip variant="caption" color={blocked ? 'rose' : 'lime'}>{w.on_leave ? 'On leave' : w.busy ? 'Busy' : 'Free'}</Chip>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {chosen && (!chosen.on_duty || !chosen.can_ring) && (
        <p role="alert" className="rounded-2xl bg-status-yellow-background p-3 text-body-medium text-status-yellow-text">
          {!chosen.can_ring ? 'This phone cannot ring now. Call the washer.' : 'This washer is off duty and may not answer.'}
        </p>
      )}
      {chosen && (
        <div className="flex flex-wrap gap-2">
          <Button size="small" disabled={busy} onClick={() => run(() => washerService.offer(bookingId, chosen.washer_id), `Job sent to ${chosen.name}`)}>
            {`Send job to ${chosen.name}`}
          </Button>
          <Button
            variant="secondary" size="small" disabled={busy}
            onClick={() => {
              if (window.confirm(`Give this job to ${chosen.name} without asking?`)) {
                run(() => washerService.assign(bookingId, chosen.washer_id), `Job given to ${chosen.name}`)
              }
            }}
          >
            Assign without asking
          </Button>
        </div>
      )}
    </section>
  )
}
