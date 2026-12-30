import { FolderSync, Library, ListChecks, Plus, SearchX, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { IndexedDocument } from '../../api/types'
import { useDocumentIndexes } from '../../hooks/useDocumentIndexes'
import { useDeleteDocuments, useDocuments } from '../../hooks/useDocuments'
import { useJobs, useSyncCorpus } from '../../hooks/useJobs'
import {
  DOCUMENT_INDEXING_LABELS,
  DOCUMENT_STATUS_LABELS,
  diskIssue,
  documentIndexing,
  locationOf,
  type DocumentIndexing,
} from '../../lib/documents'
import { formatBytes, formatDate } from '../../lib/format'
import { isSyncing } from '../../lib/jobs'
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog'
import { DocumentDetails } from '../DocumentDetails/DocumentDetails'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { FileIcon } from '../FileIcon/FileIcon'
import { DocumentIndexingBadge, DocumentStatusBadge } from '../StatusBadge/StatusBadge'
import { RefreshButton } from '../RefreshButton/RefreshButton'
import local from './DocumentsPanel.module.css'
import styles from '../../styles/tablePanel.module.css'

/** How far a file is indexed, or what a sync found wrong with it on disk. */
type DiskFilter = 'stale' | 'missing'
type StatusFilter = DocumentIndexing | DiskFilter | 'all'

const INDEXING_OPTIONS = Object.keys(DOCUMENT_INDEXING_LABELS) as DocumentIndexing[]
const DISK_OPTIONS: DiskFilter[] = ['stale', 'missing']

/** How many file names the remove dialog lists before it switches to a count. */
const NAMES_SHOWN = 5

const byName = (a: IndexedDocument, b: IndexedDocument) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
  a.display_path.localeCompare(b.display_path)

function matchesQuery(document: IndexedDocument, query: string) {
  return query === '' || document.display_path.toLowerCase().includes(query)
}

function matchesStatus(document: IndexedDocument, status: StatusFilter) {
  if (status === 'all') return true
  if (status === 'stale' || status === 'missing') return diskIssue(document) === status
  return documentIndexing(document) === status
}

/** How many of the documents each filter option would show. */
function countByStatus(documents: readonly IndexedDocument[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const document of documents) {
    const indexing = documentIndexing(document)
    counts[indexing] = (counts[indexing] ?? 0) + 1
    const disk = diskIssue(document)
    if (disk) counts[disk] = (counts[disk] ?? 0) + 1
  }
  return counts
}

interface DocumentsPanelProps {
  /** A document to select, scroll to and focus, e.g. when opened from Add files. */
  highlightId?: string | null
  /** Opens Add files. */
  onAddFiles?(): void
}

export function DocumentsPanel({ highlightId = null, onAddFiles }: DocumentsPanelProps) {
  const documents = useDocuments()
  const remove = useDeleteDocuments()
  const jobs = useJobs()
  const sync = useSyncCorpus()
  const syncing = sync.isPending || isSyncing(jobs.data)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const highlightRef = useRef<HTMLTableRowElement>(null)
  const [selectedId, setSelectedId] = useState<string | null>(highlightId)
  const [shownHighlight, setShownHighlight] = useState(highlightId)
  // Select mode: checkboxes instead of the details pane, for removing several files at once.
  const [selecting, setSelecting] = useState(false)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  // The files waiting for the user to confirm their removal.
  const [removing, setRemoving] = useState<IndexedDocument[] | null>(null)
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
  const searched = sorted.filter((document) => matchesQuery(document, needle))
  const shown = searched.filter((document) => matchesStatus(document, status))
  // Counts follow the search, so each option says how many rows it would show.
  const counts = countByStatus(searched)
  const selected = sorted.find((document) => document.id === selectedId) ?? null
  const indexes = useDocumentIndexes(selected?.id ?? null)
  // Derived from the list, so files that disappear drop out of the selection by themselves.
  const selection = sorted.filter((document) => checked.has(document.id))
  const shownChecked = shown.filter((document) => checked.has(document.id)).length
  const allShownChecked = shown.length > 0 && shownChecked === shown.length

  // Bring the document opened from Add files into view once the list has loaded.
  const loaded = documents.isSuccess
  useEffect(() => {
    const row = highlightRef.current
    if (!loaded || !row) return
    row.scrollIntoView?.({ block: 'center' })
    row.focus({ preventScroll: true })
  }, [loaded, highlightId])

  const startSelecting = () => {
    setSelecting(true)
    setSelectedId(null)
  }
  const stopSelecting = () => {
    setSelecting(false)
    setChecked(new Set())
  }
  const toggle = (id: string) =>
    setChecked((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const toggleShown = () =>
    setChecked((previous) => {
      const next = new Set(previous)
      for (const document of shown) {
        if (allShownChecked) next.delete(document.id)
        else next.add(document.id)
      }
      return next
    })
  const closeRemove = () => {
    setRemoving(null)
    remove.reset()
  }
  const confirmRemove = () => {
    if (!removing) return
    const ids = removing.map((document) => document.id)
    remove.mutate(ids, {
      onSuccess: () => {
        closeRemove()
        stopSelecting()
        if (ids.includes(selectedId ?? '')) setSelectedId(null)
      },
    })
  }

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
          {sorted.length > 0 && (
            <>
              <button
                type="button"
                className={styles.button}
                title="Check every file for changes on disk"
                disabled={syncing}
                onClick={() => sync.mutate()}
              >
                <FolderSync
                  size={16}
                  className={syncing ? local.spin : undefined}
                  aria-hidden="true"
                />
                {syncing ? 'Syncing…' : 'Sync'}
              </button>
              <button
                type="button"
                className={`${styles.button} ${local.toggle}`}
                aria-pressed={selecting}
                onClick={selecting ? stopSelecting : startSelecting}
              >
                <ListChecks size={16} aria-hidden="true" />
                Select
              </button>
            </>
          )}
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
              <option value="all">All statuses ({searched.length})</option>
              <optgroup label="Indexing">
                {INDEXING_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {DOCUMENT_INDEXING_LABELS[option]} ({counts[option] ?? 0})
                  </option>
                ))}
              </optgroup>
              <optgroup label="On disk">
                {DISK_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {DOCUMENT_STATUS_LABELS[option]} ({counts[option] ?? 0})
                  </option>
                ))}
              </optgroup>
            </select>
            {sync.isError && (
              <span role="alert" className={local.syncError}>
                Couldn't start the sync: {sync.error.message}
              </span>
            )}
          </div>

          {selecting && (
            <div role="toolbar" aria-label="Selected documents" className={local.selectionBar}>
              <span className={local.count} data-empty={selection.length === 0} aria-live="polite">
                {selection.length} selected
              </span>
              <button
                type="button"
                className={local.danger}
                disabled={selection.length === 0}
                onClick={() => setRemoving(selection)}
              >
                <Trash2 size={16} aria-hidden="true" />
                Remove from corpus
              </button>
              <button type="button" className={local.done} onClick={stopSelecting}>
                Done
              </button>
            </div>
          )}

          {shown.length === 0 ? (
            <EmptyState icon={SearchX} message="No documents match these filters." />
          ) : (
            <div className={selected ? `${local.body} ${local.split}` : local.body}>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {selecting && (
                        <th scope="col" className={local.check}>
                          <input
                            type="checkbox"
                            aria-label="Select all shown documents"
                            checked={allShownChecked}
                            ref={(element) => {
                              if (element)
                                element.indeterminate = shownChecked > 0 && !allShownChecked
                            }}
                            onChange={toggleShown}
                          />
                        </th>
                      )}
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
                        className={rowClass(document, selectedId, checked)}
                        onClick={() =>
                          selecting ? toggle(document.id) : setSelectedId(document.id)
                        }
                      >
                        {selecting && (
                          <td className={local.check}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${document.name}`}
                              checked={checked.has(document.id)}
                              onClick={(event) => event.stopPropagation()}
                              onChange={() => toggle(document.id)}
                            />
                          </td>
                        )}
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
                              {selecting ? (
                                <div className={styles.name}>{document.name}</div>
                              ) : (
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
                              )}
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
                    onRemove={() => setRemoving([selected])}
                  />
                </aside>
              )}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={removing !== null}
        title={removeTitle(removing ?? [])}
        confirmLabel="Remove"
        busyLabel="Removing…"
        busy={remove.isPending}
        error={
          remove.isError
            ? `Couldn't remove the ${removing?.length === 1 ? 'file' : 'files'}: ${remove.error.message}`
            : null
        }
        onConfirm={confirmRemove}
        onCancel={closeRemove}
      >
        <RemoveMessage documents={removing ?? []} />
      </ConfirmDialog>
    </section>
  )
}

function rowClass(
  document: IndexedDocument,
  selectedId: string | null,
  checked: ReadonlySet<string>,
) {
  const classes = [local.row]
  if (document.id === selectedId) classes.push(local.selected)
  if (checked.has(document.id)) classes.push(local.checked)
  return classes.join(' ')
}

function removeTitle(documents: IndexedDocument[]) {
  return documents.length === 1
    ? `Remove ${documents[0].name} from the corpus?`
    : `Remove ${documents.length} files from the corpus?`
}

function RemoveMessage({ documents }: { documents: IndexedDocument[] }) {
  const one = documents.length === 1
  const more = documents.length - NAMES_SHOWN
  return (
    <>
      {!one && (
        <ul className={local.removeList}>
          {documents.slice(0, NAMES_SHOWN).map((document) => (
            <li key={document.id}>{document.name}</li>
          ))}
        </ul>
      )}
      {more > 0 && <p>and {more} more</p>}
      <p>
        {one ? 'Its' : 'Their'} chunks and vectors are removed from every index.{' '}
        {one ? 'The file on disk is' : 'The files on disk are'} not touched.
      </p>
    </>
  )
}
