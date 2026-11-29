import { Library, RefreshCw, SearchX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { DocumentStatus, IndexedDocument } from '../../api/types'
import { useDocuments } from '../../hooks/useDocuments'
import { DOCUMENT_STATUS_LABELS, locationOf } from '../../lib/documents'
import { formatBytes, formatDate } from '../../lib/format'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { FileIcon } from '../FileIcon/FileIcon'
import { DocumentStatusBadge } from '../StatusBadge/StatusBadge'
import local from './DocumentsPanel.module.css'
import styles from '../../styles/tablePanel.module.css'

type StatusFilter = DocumentStatus | 'all'

const STATUS_OPTIONS = Object.keys(DOCUMENT_STATUS_LABELS) as DocumentStatus[]

const byName = (a: IndexedDocument, b: IndexedDocument) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
  a.display_path.localeCompare(b.display_path)

function matches(document: IndexedDocument, query: string, status: StatusFilter) {
  if (status !== 'all' && document.status !== status) return false
  if (query === '') return true
  return document.display_path.toLowerCase().includes(query)
}

interface DocumentsPanelProps {
  /** A document to highlight and scroll to, e.g. when opened from Browse. */
  highlightId?: string | null
}

export function DocumentsPanel({ highlightId = null }: DocumentsPanelProps) {
  const documents = useDocuments()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const highlightRef = useRef<HTMLTableRowElement>(null)

  const sorted = useMemo(() => [...(documents.data ?? [])].sort(byName), [documents.data])
  const needle = query.trim().toLowerCase()
  const shown = sorted.filter((document) => matches(document, needle, status))
  const filtering = needle !== '' || status !== 'all'

  // Bring the highlighted row into view once the list has loaded.
  const loaded = documents.isSuccess
  useEffect(() => {
    const row = highlightRef.current
    if (!loaded || !row) return
    row.scrollIntoView?.({ block: 'center' })
    row.focus({ preventScroll: true })
  }, [loaded, highlightId])

  return (
    <section className={styles.panel} aria-labelledby="documents-title">
      <header className={styles.header}>
        <div>
          <h2 id="documents-title" className={styles.title}>
            Library
          </h2>
          <p className={styles.subtitle}>
            Every file you have added and where it stands in the knowledge index: added, indexed,
            changed, failed or missing.
          </p>
        </div>
        <button type="button" className={styles.button} onClick={() => void documents.refetch()}>
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </header>

      {documents.isPending ? (
        <EmptyState icon={Library} message="Loading documents…" />
      ) : documents.isError ? (
        <ErrorCard message={documents.error.message} onRetry={() => void documents.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Library}
          message="No files added yet. Select a file or folder in Browse files and add it."
        />
      ) : (
        <>
          <div className={local.filters}>
            <input
              type="search"
              className={local.search}
              placeholder="Search name or location…"
              aria-label="Search documents"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <select
              className={local.select}
              aria-label="Filter by status"
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
            >
              <option value="all">All statuses</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {DOCUMENT_STATUS_LABELS[option]}
                </option>
              ))}
            </select>
          </div>

          {shown.length === 0 ? (
            <EmptyState icon={SearchX} message="No documents match these filters." />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Document</th>
                    <th scope="col">Status</th>
                    <th scope="col">Size</th>
                    <th scope="col">Modified</th>
                    <th scope="col">Added</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((document) => (
                    <tr
                      key={document.id}
                      ref={document.id === highlightId ? highlightRef : undefined}
                      data-highlighted={document.id === highlightId ? 'true' : undefined}
                      aria-current={document.id === highlightId ? 'true' : undefined}
                      tabIndex={document.id === highlightId ? -1 : undefined}
                    >
                      <td className={styles.main}>
                        <div className={local.document}>
                          <FileIcon
                            node={{
                              kind: 'file',
                              name: document.name,
                              extension: document.extension,
                            }}
                          />
                          <div className={local.names}>
                            <div className={styles.name}>{document.name}</div>
                            <div className={styles.subline} title={document.display_path}>
                              {locationOf(document.display_path)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <DocumentStatusBadge status={document.status} />
                      </td>
                      <td className={styles.secondary}>{formatBytes(document.size_bytes)}</td>
                      <td className={styles.secondary}>{formatDate(document.modified_at_disk)}</td>
                      <td className={styles.secondary}>{formatDate(document.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <footer className={styles.footer} role="status">
            {filtering
              ? `${shown.length} of ${sorted.length} documents`
              : sorted.length === 1
                ? '1 document'
                : `${sorted.length} documents`}
          </footer>
        </>
      )}
    </section>
  )
}
