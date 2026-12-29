import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { InputBase } from '@/components/base/input/input'
import { playAlert } from '../utils/audioAlert'
import { failedOffers, offerText, washerError, washerService, type JobIssue, type JobOffer } from '../services/washerService'

/** Red alerts on every page: a washer has a problem, or nobody took a job. */
export const WasherAlerts: React.FC = () => {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [issues, setIssues] = useState<JobIssue[]>([])
  const [offers, setOffers] = useState<JobOffer[]>([])
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [sound, setSound] = useState(() => {
    try { return localStorage.getItem('rwash_washer_sound') === 'on' } catch { return false }
  })
  const [stripDismissed, setStripDismissed] = useState(() => {
    try { return sessionStorage.getItem('rwash_washer_sound_strip') === 'dismissed' } catch { return false }
  })
  const known = useRef(new Set<string>())
  const lastSig = useRef('')

  const load = useCallback(async () => {
    try {
      const [i, o] = await Promise.all([washerService.openIssues(), washerService.recentOffers()])
      const failed = failedOffers(o)
      // Same alerts par dobara state mat set karo — 30s poll par bhi
      // screen refresh/flicker nahi hoga, sirf asal change par update hoga.
      const sig = JSON.stringify([
        i.map((x) => `${x.id}:${x.kind}`),
        failed.map((x) => `${x.id}:${x.status}:${x.expires_at}`),
      ])
      if (sig === lastSig.current) return
      lastSig.current = sig
      setIssues(i); setOffers(failed)
    } catch {
      // The last known alerts stay on screen; the next change or minute loads again.
    }
  }, [])

  useEffect(() => {
    load()
    const stop = washerService.watch('washer-alerts', ['job_offers', 'job_issues', 'job_assignments'], load)
    // An offer can run out of time with no database change at that moment.
    const timer = setInterval(load, 30_000)
    return () => { stop(); clearInterval(timer) }
  }, [load])

  useEffect(() => {
    const ids = [...issues, ...offers].map((x) => x.id)
    if (ids.some((id) => !known.current.has(id)) && sound) playAlert()
    known.current = new Set(ids)
  }, [issues, offers, sound])

  const reply = async (issue: JobIssue) => {
    try {
      await washerService.resolveIssue(issue.id, replies[issue.id] ?? '')
      showToast('Reply sent to the washer', 'success')
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    load()
  }

  return (
    <div className="flex flex-col gap-2">
      {!sound && !stripDismissed && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-status-yellow-background px-4 py-2 text-body-medium text-status-yellow-text">
          <span>Washer alerts have no sound yet.</span>
          <span className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" size="small" onClick={() => {
              setSound(true)
              try { localStorage.setItem('rwash_washer_sound', 'on') } catch { /* private mode */ }
              playAlert()
            }}>Turn on sound</Button>
            <Button variant="ghost" size="small" aria-label="Dismiss sound reminder" onClick={() => {
              setStripDismissed(true)
              try { sessionStorage.setItem('rwash_washer_sound_strip', 'dismissed') } catch { /* private mode */ }
            }}>Dismiss</Button>
          </span>
        </div>
      )}
      {issues.map((i) => (
        <div key={i.id} role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-status-rose-background px-4 py-3 text-body-medium text-status-rose-text">
          <span className="min-w-48 flex-1">
            <strong>{i.staff?.name ?? 'Washer'}</strong>: {i.kind.replace(/_/g, ' ')} ({i.bookings?.display_id ?? i.booking_id.slice(0, 8)})
            {i.note && ` — ${i.note}`}
            {i.staff?.phone && <a className="ms-2 underline" href={`tel:${i.staff.phone}`}>Call {i.staff.phone}</a>}
          </span>
          <InputBase
            aria-label={`Reply to ${i.staff?.name ?? 'washer'}`} placeholder="Reply to washer" maxLength={300}
            value={replies[i.id] ?? ''} onChange={(e) => setReplies((r) => ({ ...r, [i.id]: e.target.value }))}
          />
          <Button size="small" disabled={!replies[i.id]?.trim()} onClick={() => reply(i)}>Send reply</Button>
        </div>
      ))}
      {offers.map((o) => (
        <div key={o.id} role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-status-rose-background px-4 py-3 text-body-medium text-status-rose-text">
          <span>
            {o.bookings?.display_id ?? 'Booking'} on {o.bookings?.booking_date}, {o.bookings?.booking_time} has no washer. {o.staff?.name ?? 'Washer'}: {offerText(o)}
          </span>
          <Button size="small" onClick={() => navigate(`/bookings?highlightId=${o.booking_id}`)}>Select another washer</Button>
        </div>
      ))}
    </div>
  )
}
