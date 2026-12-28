import React, { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { Pagination } from '@/components/base/pagination/pagination'
import { deviceText, washerError, washerService, type PushDevice } from '../services/washerService'
import { useAdminMode } from '../context/AdminModeContext'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

/** Every device that can get notifications, with one test button each. */
export const Devices: React.FC = () => {
  const { mode } = useAdminMode()
  const [devices, setDevices] = useState<PushDevice[] | null>(null)
  const [error, setError] = useState('')
  const [results, setResults] = useState<Record<string, { ok: boolean; text: string } | 'busy'>>({})
  const [pages, setPages] = useState<Record<string, number>>({})

  const load = useCallback(async () => {
    try {
      setDevices(await washerService.devices()); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])
  useEffect(() => { load() }, [load])

  const test = async (d: PushDevice) => {
    setResults((r) => ({ ...r, [d.id]: 'busy' }))
    try {
      await washerService.testDevice(d)
      const at = new Date().toLocaleTimeString('en-IN', { timeStyle: 'short' })
      setResults((r) => ({ ...r, [d.id]: { ok: true, text: `Sent to Firebase at ${at}. Check the device.` } }))
    } catch (e) {
      setResults((r) => ({ ...r, [d.id]: { ok: false, text: washerError(e) } }))
    }
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title-1-semibold text-text-primary">Devices</h1>
          <p className="text-body-regular text-text-secondary">Phones and browsers registered for notifications. A test goes only to that one device.</p>
        </div>
        <Button variant="secondary" onClick={load}>Refresh</Button>
      </div>
      {error && <div role="alert" className="rounded-2xl bg-status-rose-background p-4 text-status-rose-text">{error}</div>}
      {!devices && !error && <p className="text-text-secondary">Loading…</p>}
      {devices && (['partner', 'customer'] as const)
        .filter((app) => (mode === 'washer' ? app === 'partner' : app === 'customer'))
        .map((app) => {
        const list = devices.filter((d) => d.app === app)
        const perPage = 10
        const totalPages = Math.max(1, Math.ceil(list.length / perPage))
        const page = Math.min(pages[app] ?? 1, totalPages)
        const paged = list.slice((page - 1) * perPage, page * perPage)
        return (
          <section key={app} className="flex flex-col gap-3">
            <h2 className="text-title-3-semibold text-text-primary">{app === 'partner' ? 'Washer devices (RWash Partner app)' : 'Customer devices (RWash customer app & website)'} ({list.length})</h2>
            {list.length === 0 && <p className="text-body-regular text-text-secondary">No device yet. It appears after {app === 'partner' ? 'a washer logs in and opens the partner app' : 'a customer logs in and opens the app or website'}.</p>}
            <ul className="flex flex-col gap-3">
              {paged.map((d) => {
                const result = results[d.id]
                return (
                  <li key={d.id} className={`${card} flex flex-wrap items-center gap-3`}>
                    <span className="min-w-48 flex-1">
                      <span className="block text-body-medium text-text-primary">{d.name ?? 'No name'} · {deviceText(d)}</span>
                      <span className="block text-body-2-medium text-text-secondary">
                        {d.version && `App ${d.version} · `}last seen {new Date(d.seen_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                      {d.noToken && (
                        <span className="block text-body-2-medium text-text-secondary">No notification token registered yet — it appears after the washer logs in and opens the partner app.</span>
                      )}
                      {result && result !== 'busy' && (
                        <span role="status" className={`block text-body-2-medium ${result.ok ? 'text-text-primary' : 'text-status-rose-text'}`}>{result.text}</span>
                      )}
                    </span>
                    <Chip variant="caption" color={d.noToken ? 'yellow' : 'neutral'}>{d.noToken ? 'Not registered' : d.kind === 'web' ? 'Website' : 'App'}</Chip>
                    <Button size="small" disabled={result === 'busy' || !!d.noToken} title={d.noToken ? 'No notification token registered yet' : undefined} onClick={() => test(d)}>Send test</Button>
                  </li>
                )
              })}
            </ul>
            {totalPages > 1 && (
              <div className="flex flex-col items-center justify-between gap-4 px-2 pt-2 sm:flex-row">
                <span className="text-body-2-medium text-text-secondary">
                  Showing {(page - 1) * perPage + 1}–{Math.min(page * perPage, list.length)} of {list.length} devices
                </span>
                <Pagination page={page} totalPages={totalPages} onChange={(p) => setPages((prev) => ({ ...prev, [app]: p }))} aria-label={`${app} devices pages`} />
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
