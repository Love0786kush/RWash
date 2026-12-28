import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RiFileTextLine } from '@remixicon/react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { Avatar } from '@/components/base/avatar/avatar'
import { InputBase } from '@/components/base/input/input'
import { washerError, washerService, DOCUMENT_NAMES, type WasherDocument } from '../services/washerService'
import { DocumentViewer } from '../components/DocumentViewer'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

type DocFilter = 'all' | 'waiting' | 'approved' | 'rejected'

const isWaiting = (d: WasherDocument) => d.status === 'uploaded' || d.status === 'pending_review'

/**
 * Washer documents — washer-wise (user-wise) sections me grouped: pehle har
 * washer ka section, uske saare documents usi ke neeche. Upar status filter
 * aur washer search hai; waiting wale documents pehle dikhte hain.
 */
export const WasherDocuments: React.FC = () => {
  const { showToast } = useToast()
  const [documents, setDocuments] = useState<WasherDocument[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [filter, setFilter] = useState<DocFilter>('all')
  const [query, setQuery] = useState('')
  const [viewer, setViewer] = useState<{ title: string; url: string | null; loading: boolean; error: string | null }>({ title: '', url: null, loading: false, error: null })

  const load = useCallback(async () => {
    try {
      setDocuments(await washerService.documents()); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    return washerService.watch('washer-documents-page', ['staff_documents', 'staff'], load)
  }, [load])

  const view = async (d: WasherDocument) => {
    const title = `${d.staff?.name ?? 'Washer'} · ${DOCUMENT_NAMES[d.doc_type] ?? d.doc_type.replace(/_/g, ' ')}`
    setViewer({ title, url: null, loading: true, error: null })
    try {
      const url = await washerService.documentUrl(d.storage_path)
      setViewer({ title, url, loading: false, error: null })
    } catch (e) {
      setViewer({ title, url: null, loading: false, error: washerError(e) })
    }
  }

  const review = async (d: WasherDocument, ok: boolean) => {
    setBusyId(d.id)
    try {
      await washerService.reviewDocument(d.id, ok, ok ? 'Approved by admin' : 'Rejected by admin')
      showToast(ok ? 'Document approved' : 'Document rejected', 'success')
    } catch (e) {
      showToast(washerError(e), 'error')
    }
    await load()
    setBusyId(null)
  }

  const counts = useMemo(() => {
    const list = documents ?? []
    return {
      all: list.length,
      waiting: list.filter(isWaiting).length,
      approved: list.filter((d) => d.status === 'approved').length,
      rejected: list.filter((d) => d.status === 'rejected').length,
    }
  }, [documents])

  const groups = useMemo(() => {
    const list = documents ?? []
    const q = query.trim().toLowerCase()
    const filtered = list.filter((d) => {
      if (filter === 'waiting' && !isWaiting(d)) return false
      if (filter === 'approved' && d.status !== 'approved') return false
      if (filter === 'rejected' && d.status !== 'rejected') return false
      if (!q) return true
      const hay = `${d.staff?.name ?? ''} ${d.staff?.phone ?? ''} ${d.staff?.city ?? ''} ${DOCUMENT_NAMES[d.doc_type] ?? d.doc_type}`.toLowerCase()
      return hay.includes(q)
    })
    const byWasher = new Map<string, { staffId: string; name: string; phone: string | null; city: string | null; photo: string | null; docs: WasherDocument[] }>()
    for (const d of filtered) {
      const g = byWasher.get(d.staff_id) ?? {
        staffId: d.staff_id,
        name: d.staff?.name ?? 'Washer',
        phone: d.staff?.phone ?? null,
        city: d.staff?.city ?? null,
        photo: d.staff?.photo_url ?? null,
        docs: [],
      }
      g.docs.push(d)
      byWasher.set(d.staff_id, g)
    }
    const out = [...byWasher.values()]
    for (const g of out) {
      g.docs.sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a)) || Date.parse(b.created_at) - Date.parse(a.created_at))
    }
    out.sort((a, b) => {
      const wa = a.docs.filter(isWaiting).length
      const wb = b.docs.filter(isWaiting).length
      return wb - wa || a.name.localeCompare(b.name)
    })
    return out
  }, [documents, filter, query])

  const filterTabs: { id: DocFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'waiting', label: 'Waiting review', count: counts.waiting },
    { id: 'approved', label: 'Approved', count: counts.approved },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
  ]

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Partnership</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Washer Documents</h1>
          <p className="mt-1 text-body-regular text-text-secondary">Every washer's documents in one place, grouped washer-wise with review status.</p>
        </div>
        <Button variant="secondary" onClick={load}>Refresh</Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="max-w-md flex-1">
          <InputBase value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by washer name, phone or city…" aria-label="Search documents by washer" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter documents">
          {filterTabs.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full border px-3.5 py-2 text-body-2-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring ${
                filter === f.id
                  ? 'border-border-button-active bg-button-primary text-text-white'
                  : 'border-border-button-default bg-background-primary-default text-text-secondary hover:text-text-primary'
              }`}
            >
              {f.label} ({f.count})
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-3xl bg-status-rose-background p-4 text-status-rose-text">
          <span>{error}</span><Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      {!documents && !error && <p className="text-text-secondary">Loading…</p>}
      {documents?.length === 0 && <p className={card}>No documents uploaded yet.</p>}
      {documents && documents.length > 0 && groups.length === 0 && <p className={card}>No documents match this filter or search.</p>}

      {groups.map((g) => {
        const waiting = g.docs.filter(isWaiting).length
        return (
          <section key={g.staffId} className="flex flex-col gap-3" aria-label={`${g.name} documents`}>
            <div className="flex flex-wrap items-center gap-3">
              <Avatar size="md" src={g.photo ?? undefined} initials={g.name.slice(0, 1).toUpperCase()} alt="" />
              <div className="min-w-48 flex-1">
                <h2 className="text-title-3-semibold text-text-primary">{g.name}</h2>
                <p className="text-body-2-medium text-text-secondary">
                  {g.phone ?? 'No phone number'}
                  {g.city ? ` · ${g.city}` : ''}
                  {` · ${g.docs.length} document${g.docs.length === 1 ? '' : 's'}`}
                </p>
              </div>
              {waiting > 0 && <Chip variant="caption" color="yellow">{waiting} waiting</Chip>}
            </div>
            <ul className="flex flex-col gap-3">
              {g.docs.map((d) => (
                <li key={d.id} className={`${card} flex flex-wrap items-center gap-3`}>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary">
                    <RiFileTextLine className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-48 flex-1">
                    <span className="block text-body-medium text-text-primary">
                      {DOCUMENT_NAMES[d.doc_type] ?? d.doc_type.replace(/_/g, ' ')}
                    </span>
                    <span className="block text-body-2-medium text-text-secondary">
                      Uploaded {new Date(d.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      {d.file_name ? ` · ${d.file_name}` : ''}
                      {d.review_note && ` · ${d.review_note}`}
                    </span>
                  </span>
                  <Chip variant="caption" color={d.status === 'approved' ? 'lime' : d.status === 'rejected' ? 'rose' : 'yellow'}>
                    {d.status.replace(/_/g, ' ')}
                  </Chip>
                  <Button variant="secondary" size="small" onClick={() => view(d)}>View</Button>
                  {isWaiting(d) && (
                    <>
                      <Button size="small" disabled={busyId === d.id} onClick={() => review(d, true)}>Approve</Button>
                      <Button variant="secondary" size="small" disabled={busyId === d.id} onClick={() => review(d, false)}>Reject</Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <DocumentViewer
        isOpen={viewer.loading || !!viewer.url || !!viewer.error}
        onClose={() => setViewer({ title: '', url: null, loading: false, error: null })}
        title={viewer.title}
        url={viewer.url}
        loading={viewer.loading}
        error={viewer.error}
      />
    </div>
  )
}
