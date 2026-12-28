import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { InputBase } from '@/components/base/input/input'
import { washerError, washerService, type SentMessage, type Washer } from '../services/washerService'

const box = 'rounded-xl border border-border-button-default bg-background-primary-default p-2'
const card = 'rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

/** What happened to one message, in plain words. */
export function messageState(m: Pick<SentMessage, 'read_at' | 'phones' | 'sent' | 'failed'>): string {
  if (m.read_at) return 'Read in the app'
  if (m.sent > 0) return 'Sent to the phone, not read yet'
  if (m.phones === 0) return 'No phone registered. The washer sees it in the app after login.'
  return m.failed === m.phones ? 'Could not be sent to the phone' : 'Waiting to be sent'
}

/** Own message, with a photo if wanted, to one washer or all. Below it: the last messages. */
export const WasherMessage: React.FC<{ washers: Washer[] }> = ({ washers }) => {
  const { showToast } = useToast()
  const [form, setForm] = useState({ to: '', title: '', body: '' })
  const [photo, setPhoto] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<SentMessage[]>([])
  const [error, setError] = useState('')
  const active = washers.filter((w) => w.is_active)

  const load = useCallback(async () => {
    try {
      setSent(await washerService.messages()); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])
  useEffect(() => { load() }, [load])

  const send = async () => {
    if (form.to === 'all' && !window.confirm(`Send this message to all ${active.length} active washers?`)) return
    setBusy(true)
    try {
      const image = photo ? await washerService.uploadPicture(photo) : null
      const n = await washerService.message(form.to === 'all' ? null : form.to, form.title, form.body, image)
      showToast(`Message queued for ${n} ${n === 1 ? 'washer' : 'washers'}`, 'success')
      setForm({ to: '', title: '', body: '' }); setPhoto(null); setFileKey((k) => k + 1)
      await load()
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    setBusy(false)
  }

  return (
    <>
      <h2 className="text-title-3-semibold text-text-primary">Message to washers</h2>
      <div className={`${card} flex flex-col gap-4`}>
        <label className="flex flex-col gap-1.5 text-body-medium">To
          <select className="h-11 w-full rounded-xl border border-border-button-default bg-background-primary-default px-3.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })}>
            <option value="">Select</option>
            <option value="all">All active washers</option>
            {active.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-body-medium">Title
          <InputBase value={form.title} maxLength={80} placeholder="e.g. Sunday duty roster" onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5 text-body-medium">Message
          <textarea className="w-full rounded-xl border border-border-button-default bg-background-primary-default px-3.5 py-2.5 text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" rows={3} maxLength={500} placeholder="Write the message for the washer app…" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5 text-body-medium">Photo (optional)
          <input
            key={fileKey} type="file" accept="image/jpeg,image/png,image/webp"
            className="h-11 w-full cursor-pointer rounded-xl border border-dashed border-border-button-default bg-background-secondary-default px-3.5 py-2 text-body-medium text-text-secondary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
          {photo && <span className="text-body-2-medium text-text-secondary">{photo.name} · {(photo.size / 1024).toFixed(0)} KB (compressed before sending)</span>}
        </label>
        <div className="flex justify-end border-t border-separator-border pt-3">
          <Button size="small" disabled={busy || !form.to || !form.title.trim() || !form.body.trim()} onClick={send}>
            {busy ? 'Sending…' : 'Send message'}
          </Button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-body-medium text-text-primary">Sent messages</h3>
        <Button size="small" variant="secondary" onClick={load}>Refresh</Button>
      </div>
      {error && <div role="alert" className="flex items-center gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text"><span className="flex-1">{error}</span><Button variant="secondary" size="small" onClick={load}>Try again</Button></div>}
      {!error && sent.length === 0 && <p className="text-body-regular text-text-secondary">No message sent yet.</p>}
      <ul className="flex flex-col gap-3">
        {sent.map((m) => (
          <li key={m.id} className={`${card} flex items-start gap-3`}>
            {m.image && <img src={m.image} alt="" loading="lazy" className="size-16 rounded-xl object-cover" />}
            <span className="min-w-0 flex-1">
              <span className="block text-body-medium text-text-primary">{m.title} · {m.washer}</span>
              <span className="block break-words text-body-regular text-text-secondary">{m.body}</span>
              <span className="block text-body-2-medium text-text-secondary">
                {new Date(m.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {messageState(m)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
