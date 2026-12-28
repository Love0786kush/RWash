import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RiArrowDownSLine, RiFileTextLine } from '@remixicon/react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { InputBase } from '@/components/base/input/input'
import { cx } from '@/utils/cx'
import { Pagination } from '@/components/base/pagination/pagination'
import { washerError, washerService, DOCUMENT_NAMES, type WasherDocument } from '../services/washerService'
import { DocumentViewer } from '../components/DocumentViewer'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

type DocFilter = 'all' | 'waiting' | 'approved' | 'rejected'

const isWaiting = (d: WasherDocument) => d.status === 'uploaded' || d.status === 'pending_review'

/**
 * Washer documents — ek row per document, washer ka normal naam row me hi.
 * Row par click karne se andar saare details aur options (View / Approve /
 * Reject) khulte hain. Upar status filter aur washer search hai; waiting
 * wale documents sabse pehle dikhte hain.
 */
export const WasherDocuments: React.FC = () => {
  const { showToast } = useToast()
  const [documents, setDocuments] = useState<WasherDocument[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [filter, setFilter] = useState<DocFilter>('all')
  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [page, setPage] = useState(1)

  useEffect(() => { setPage(1) }, [filter, query])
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

  const rows = useMemo(() => {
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
    return [...filtered].sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a)) || Date.parse(b.created_at) - Date.parse(a.created_at))
  }, [documents, filter, query])

  const DOCS_PER_PAGE = 10
  const totalPages = Math.max(1, Math.ceil(rows.length / DOCS_PER_PAGE))
  const effectivePage = Math.min(page, totalPages)
  const pagedRows = rows.slice((effectivePage - 1) * DOCS_PER_PAGE, effectivePage * DOCS_PER_PAGE)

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
          <p className="mt-1 text-body-regular text-text-secondary">One row per document with the washer's name. Click a row to see its details and all actions.</p>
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
      {documents && documents.length > 0 && rows.length === 0 && <p className={card}>No documents match this filter or search.</p>}

      <ul className="flex flex-col gap-3">
        {pagedRows.map((d) => {
          const expanded = expandedId === d.id
          const docLabel = DOCUMENT_NAMES[d.doc_type] ?? d.doc_type.replace(/_/g, ' ')
          return (
            <li key={d.id} className={card}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring rounded-2xl"
                aria-expanded={expanded}
                aria-label={`${d.staff?.name ?? 'Washer'}, ${docLabel}`}
                onClick={() => setExpandedId(expanded ? null : d.id)}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary">
                  <RiFileTextLine className="size-5" aria-hidden />
                </span>
                <span className="min-w-48 flex-1">
                  <span className="block text-body-medium text-text-primary">
                    <span className="font-semibold">{d.staff?.name ?? 'Washer'}</span>
                    <span className="text-text-secondary"> · {docLabel}</span>
                  </span>
                  <span className="block text-body-2-medium text-text-secondary">
                    Uploaded {new Date(d.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    {d.file_name ? ` · ${d.file_name}` : ''}
                  </span>
                </span>
                <Chip variant="caption" color={d.status === 'approved' ? 'lime' : d.status === 'rejected' ? 'rose' : 'yellow'}>
                  {d.status.replace(/_/g, ' ')}
                </Chip>
                <RiArrowDownSLine
                  className={cx('size-5 shrink-0 text-foreground-icon-secondary transition-transform duration-300', expanded && 'rotate-180')}
                  aria-hidden
                />
              </button>

              {expanded && (
                <div className="mt-3 flex flex-col gap-3 border-t border-separator-border pt-3">
                  <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-body-2-medium text-text-secondary">
                    <span>Washer: <span className="text-text-primary">{d.staff?.name ?? 'Washer'}</span></span>
                    <span>Phone: <span className="text-text-primary">{d.staff?.phone ?? '—'}</span></span>
                    <span>City: <span className="text-text-primary">{d.staff?.city ?? '—'}</span></span>
                    <span>Document: <span className="text-text-primary">{docLabel}</span></span>
                    <span>Status: <span className="text-text-primary">{d.status.replace(/_/g, ' ')}</span></span>
                    {d.review_note && <span>Note: <span className="text-text-primary">{d.review_note}</span></span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="small" onClick={() => view(d)}>View</Button>
                    {isWaiting(d) && (
                      <>
                        <Button size="small" disabled={busyId === d.id} onClick={() => review(d, true)}>Approve</Button>
                        <Button variant="secondary" size="small" disabled={busyId === d.id} onClick={() => review(d, false)}>Reject</Button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-4 px-2 pt-2 sm:flex-row">
          <span className="text-body-2-medium text-text-secondary">
            Showing {(effectivePage - 1) * DOCS_PER_PAGE + 1}–{Math.min(effectivePage * DOCS_PER_PAGE, rows.length)} of {rows.length} documents
          </span>
          <Pagination page={effectivePage} totalPages={totalPages} onChange={setPage} aria-label="Documents pages" />
        </div>
      )}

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
