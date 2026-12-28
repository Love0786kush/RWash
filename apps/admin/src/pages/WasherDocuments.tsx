import React, { useCallback, useEffect, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { washerError, washerService, DOCUMENT_NAMES, type WasherDocument } from '../services/washerService'
import { DocumentViewer } from '../components/DocumentViewer'

const card = 'rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

export const WasherDocuments: React.FC = () => {
  const { showToast } = useToast()
  const [documents, setDocuments] = useState<WasherDocument[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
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
    return washerService.watch('washer-documents-page', ['staff_documents'], load)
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

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title-1-semibold text-text-primary">Washer Documents</h1>
          <p className="text-body-regular text-text-secondary">
            All documents uploaded by washers in the RWash Partner app, with review status.
          </p>
        </div>
        <Button variant="secondary" onClick={load}>Refresh</Button>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text">
          {error}<Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}
      {!documents && !error && <p className="text-text-secondary">Loading…</p>}
      {documents?.length === 0 && <p className={card}>No documents uploaded yet.</p>}

      <ul className="flex flex-col gap-3">
        {documents?.map((d) => (
          <li key={d.id} className={`${card} flex flex-wrap items-center gap-3`}>
            <span className="min-w-48 flex-1">
              <span className="block text-body-medium text-text-primary">
                {d.staff?.name ?? 'Washer'} · {DOCUMENT_NAMES[d.doc_type] ?? d.doc_type.replace(/_/g, ' ')}
              </span>
              <span className="block text-body-2-medium text-text-secondary">
                Uploaded {new Date(d.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                {d.review_note && ` · ${d.review_note}`}
              </span>
            </span>
            <Chip variant="caption" color={d.status === 'approved' ? 'lime' : d.status === 'rejected' ? 'rose' : 'yellow'}>
              {d.status.replace(/_/g, ' ')}
            </Chip>
            <Button variant="secondary" size="small" onClick={() => view(d)}>View</Button>
            {(d.status === 'uploaded' || d.status === 'pending_review') && (
              <>
                <Button size="small" disabled={busyId === d.id} onClick={() => review(d, true)}>Approve</Button>
                <Button variant="secondary" size="small" disabled={busyId === d.id} onClick={() => review(d, false)}>Reject</Button>
              </>
            )}
          </li>
        ))}
      </ul>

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
