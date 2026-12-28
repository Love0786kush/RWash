import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/base/buttons/button'
import { bookingStart, washerError, washerService, withoutWasher, type OpenBooking } from '../services/washerService'

const TWO_HOURS = 2 * 3600_000

/** Nearest booking first. Red when it starts in less than two hours. */
export const BookingsWithoutWasher: React.FC = () => {
  const navigate = useNavigate()
  const [list, setList] = useState<OpenBooking[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setList(withoutWasher(await washerService.openBookings())); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    const stop = washerService.watch('without-washer', ['bookings', 'job_assignments'], load)
    const timer = setInterval(load, 60_000)
    return () => { stop(); clearInterval(timer) }
  }, [load])

  return (
    <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
      <h3 className="mb-3 text-title-3-semibold text-text-primary">Bookings without washer</h3>
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 text-body-regular text-status-rose-text">
          {error}<Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      {!list && !error && <p className="text-body-regular text-text-secondary">Loading…</p>}
      {list?.length === 0 && <p className="text-body-regular text-text-secondary">Every coming booking has a washer.</p>}
      <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
        {list?.map((b) => {
          const soon = !(bookingStart(b.booking_date, b.booking_time) - Date.now() >= TWO_HOURS)
          return (
            <li key={b.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2 text-body-medium ${soon ? 'bg-status-rose-background text-status-rose-text' : 'bg-background-primary-default text-text-primary'}`}>
              <span>{b.booking_date}, {b.booking_time} · {b.customers?.name ?? 'Walk-in'} · {b.status}</span>
              <Button size="small" variant="secondary" onClick={() => navigate(`/bookings?highlightId=${b.id}`)}>
                {b.status === 'Pending' ? 'Open' : 'Select washer'}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
