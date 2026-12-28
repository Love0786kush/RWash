import React, { useEffect } from 'react'
import { Modal } from './Modal'

interface DocumentViewerProps {
  isOpen: boolean
  onClose: () => void
  title: string
  url: string | null
  loading?: boolean
  error?: string | null
}

/** In-window document viewer: image/PDF signed URL is shown inside the admin,
 *  never in a separate tab. PDFs embed via iframe; images via img. */
export const DocumentViewer: React.FC<DocumentViewerProps> = ({ isOpen, onClose, title, url, loading, error }) => {
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  const isPdf = !!url && /\.pdf(\?|#|$)/i.test(url)

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="xl">
      <div className="flex max-h-[70vh] min-h-64 items-center justify-center overflow-hidden rounded-2lg border border-border-button-default bg-background-secondary-default">
        {loading ? (
          <p className="text-body-regular text-text-secondary">Opening document…</p>
        ) : error ? (
          <p className="px-6 text-center text-body-regular text-status-rose-text">{error}</p>
        ) : !url ? (
          <p className="text-body-regular text-text-secondary">No document to show.</p>
        ) : isPdf ? (
          <iframe src={url} title={title} className="h-[70vh] w-full" />
        ) : (
          <img src={url} alt={title} className="max-h-[70vh] w-full object-contain" />
        )}
      </div>
      {url && !error && (
        <p className="mt-3 break-all text-caption-1-regular text-text-tertiary">
          Signed link expires in 60 seconds. <a href={url} target="_blank" rel="noopener noreferrer" className="underline">Open in new tab</a> if needed.
        </p>
      )}
    </Modal>
  )
}
