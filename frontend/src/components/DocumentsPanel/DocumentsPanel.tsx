import { Library, Plus, SearchX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { IndexedDocument } from '../../api/types'
import { useDocumentIndexes } from '../../hooks/useDocumentIndexes'
import { useDocuments } from '../../hooks/useDocuments'
import {
  DOCUMENT_INDEXING_LABELS,
  diskIssue,
  documentIndexing,
  locationOf,
  type DocumentIndexing,
} from '../../lib/documents'
import { formatBytes, formatDate } from '../../lib/format'
import { DocumentDetails } from '../DocumentDetails/DocumentDetails'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { FileIcon } from '../FileIcon/FileIcon'
import { DocumentIndexingBadge, DocumentStatusBadge } from '../StatusBadge/StatusBadge'
import { RefreshButton } from '../RefreshButton/RefreshButton'
import local from './DocumentsPanel.module.css'
import styles from '../../styles/tablePanel.module.css'

type StatusFilter = DocumentIndexing | 'all'

const STATUS_OPTIONS = Object.keys(DOCUMENT_INDEXING_LABELS) as DocumentIndexing[]

const byName = (a: IndexedDocument, b: IndexedDocument) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
  a.display_path.localeCompare(b.display_path)

function matches(document: IndexedDocument, query: string, status: StatusFilter) {
  if (status !== 'all' && documentIndexing(document) !== status) return false
  if (query === '') return true
  return document.display_path.toLowerCase().includes(query)
}

interface DocumentsPanelProps {
  /** A document to select, scroll to and focus, e.g. when opened from Add files. */
  highlightId?: string | null
  /** Opens Add files. */
  onAddFiles?(): void
}

export function DocumentsPanel({ highlightId = null, onAddFiles }: DocumentsPanelProps) {
  const documents = useDocuments()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const highlightRef = useRef<HTMLTableRowElement>(null)
  const [selectedId, setSelectedId] = useState<string | null>(highlightId)
  const [shownHighlight, setShownHighlight] = useState(highlightId)
  // A document opened from Add files is selected, and the filters cleared so it shows.
  if (highlightId !== shownHighlight) {
    setShownHighlight(highlightId)
    if (highlightId) {
      setSelectedId(highlightId)
      setQuery('')
      setStatus('all')
    }
  }

  const sorted = useMemo(() => [...(documents.data ?? [])].sort(byName), [documents.data])
  const needle = query.trim().toLowerCase()
  const shown = sorted.filter((document) => matches(document, needle, status))
  const selected = sorted.find((document) => document.id === selectedId) ?? null
  const indexes = useDocumentIndexes(selected?.id ?? null)

  // Bring the document opened from Add files into view once the list has loaded.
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
            Corpus files
          </h2>
          <p className={styles.subtitle}>Every file your indexes are built from.</p>
        </div>
        <div className={local.actions}>
          <RefreshButton onRefresh={() => documents.refetch()} />
          {onAddFiles && (
            <button type="button" className={local.primary} onClick={onAddFiles}>
              <Plus size={16} aria-hidden="true" />
              Add files
            </button>
          )}
        </div>
      </header>

      {documents.isPending ? (
        <EmptyState icon={Library} message="Loading documents…" />
      ) : documents.isError ? (
        <ErrorCard message={documents.error.message} onRetry={() => void documents.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Library}
          message="No files yet. Add documents from your disks to build indexes from them."
        >
          {onAddFiles && (
            <button type="button" className={local.primary} onClick={onAddFiles}>
              <Plus size={16} aria-hidden="true" />
              Add files
            </button>
          )}
        </EmptyState>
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
                  {DOCUMENT_INDEXING_LABELS[option]}
                </option>
              ))}
            </select>
          </div>

          {shown.length === 0 ? (
            <EmptyState icon={SearchX} message="No documents match these filters." />
          ) : (
            <div className={selected ? `${local.body} ${local.split}` : local.body}>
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
                        aria-current={document.id === selectedId ? 'true' : undefined}
                        tabIndex={document.id === highlightId ? -1 : undefined}
                        className={
                          document.id === selectedId ? `${local.row} ${local.selected}` : local.row
                        }
                        onClick={() => setSelectedId(document.id)}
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
                              <button
                                type="button"
                                className={`${styles.name} ${local.open}`}
                                aria-pressed={document.id === selectedId}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  setSelectedId(document.id)
                                }}
                              >
                                {document.name}
                              </button>
                              <div className={styles.subline} title={document.display_path}>
                                {locationOf(document.display_path)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className={local.badges}>
                            <DocumentIndexingBadge document={document} />
                            {diskIssue(document) && (
                              <DocumentStatusBadge status={document.status} />
                            )}
                          </div>
                        </td>
                        <td className={styles.secondary}>{formatBytes(document.size_bytes)}</td>
                        <td className={styles.secondary}>
                          {formatDate(document.modified_at_disk)}
                        </td>
                        <td className={styles.secondary}>{formatDate(document.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selected && (
                <aside className={local.pane} aria-label="Document details">
                  <DocumentDetails
                    document={selected}
                    indexes={indexes.data ?? null}
                    onClose={() => setSelectedId(null)}
                  />
                </aside>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
