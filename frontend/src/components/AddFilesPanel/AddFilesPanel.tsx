import { useQueryClient } from '@tanstack/react-query'
import { FolderOpen, SearchX, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import type { IndexedDocument } from '../../api/types'
import { useDocuments } from '../../hooks/useDocuments'
import { useAddToIndex, useJobs } from '../../hooks/useJobs'
import { useRecentFolders } from '../../hooks/useRecentFolders'
import { useScan } from '../../hooks/useScan'
import { isStringOrNull, useStoredState } from '../../hooks/useStoredState'
import { countInside, findDocument, indexByPath } from '../../lib/documents'
import { formatBytes } from '../../lib/format'
import { coverageFor } from '../../lib/jobs'
import { filterTree } from '../../lib/search'
import {
  ancestorsOf,
  buildRoot,
  countDocuments,
  countFolders,
  findNode,
  totalSize,
  type TreeNode,
} from '../../lib/tree'
import { AddFolderDialog } from '../AddFolderDialog/AddFolderDialog'
import { DetailsPane } from '../DetailsPane/DetailsPane'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { FolderPickerDialog } from '../FolderPickerDialog/FolderPickerDialog'
import { IndexBanner, type TrackedAdd } from '../IndexBanner/IndexBanner'
import { SearchBox } from '../SearchBox/SearchBox'
import { SourceBar } from '../SourceBar/SourceBar'
import { TreeView } from '../TreeView/TreeView'
import styles from './AddFilesPanel.module.css'

export const SCANNED_KEY = 'localnest.browse.scannedPath'
export const SELECTED_KEY = 'localnest.browse.selectedPath'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** "12 documents · 3 folders · 7.3 MB" for the scanned tree. */
function scanSummary(root: TreeNode): string {
  return [
    plural(countDocuments(root), 'document'),
    plural(countFolders(root), 'folder'),
    formatBytes(totalSize(root)),
  ].join(' · ')
}

interface AddFilesPanelProps {
  open: boolean
  onClose(): void
  /** Opens the job list, e.g. from the progress banner. */
  onViewJobs(): void
  /** Shows an added file in Corpus files. */
  onShowInCorpus(document: IndexedDocument): void
}

/** The side panel for finding files on disk and adding them to the corpus. */
export function AddFilesPanel({ open, onClose, onViewJobs, onShowInCorpus }: AddFilesPanelProps) {
  // The scanned folder and selection survive closing the panel and reloading the page.
  const [scannedPath, setScannedPath] = useStoredState(SCANNED_KEY, null, isStringOrNull)
  const [selectedPath, setSelectedPath] = useStoredState(SELECTED_KEY, null, isStringOrNull)
  const [chosenPath, setChosenPath] = useState(() => scannedPath ?? '')
  const [pickerOpen, setPickerOpen] = useState(false)
  const queryClient = useQueryClient()
  const { recent, add } = useRecentFolders()

  // Don't touch the disk until the panel is first opened.
  const [used, setUsed] = useState(open)
  if (open && !used) setUsed(true)
  const scan = useScan(used ? scannedPath : null)

  const root: TreeNode | null = useMemo(
    () => (scannedPath && scan.data ? buildRoot(scannedPath, scan.data) : null),
    [scannedPath, scan.data],
  )

  // Look the selection up in the latest scan so Refresh never shows stale details.
  const selected = useMemo(
    () => (root && selectedPath ? findNode(root, selectedPath) : null),
    [root, selectedPath],
  )

  // When the tree (re)mounts, e.g. on reopening, open the folders down to the selection.
  const openToSelection = useMemo(
    () =>
      root && selectedPath ? new Set([root.path, ...ancestorsOf(root, selectedPath)]) : undefined,
    [root, selectedPath],
  )

  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''
  const filtered = useMemo(() => (root ? filterTree(root, query) : null), [root, query])

  useEffect(() => {
    if (scannedPath && scan.isSuccess) add(scannedPath)
  }, [scannedPath, scan.isSuccess, add])

  const [confirmFolder, setConfirmFolder] = useState<TreeNode | null>(null)
  const [tracked, setTracked] = useState<(TrackedAdd & { path: string }) | null>(null)
  const jobs = useJobs()
  const documents = useDocuments()
  const addToIndex = useAddToIndex()
  const allJobs = jobs.data ?? []

  const documentIndex = useMemo(() => indexByPath(documents.data ?? []), [documents.data])
  const coverage = useMemo(
    () => (selected ? coverageFor(jobs.data ?? [], selected.path) : null),
    [jobs.data, selected],
  )

  const submit = (node: TreeNode) => {
    const { name, path } = node
    setTracked({ name, path, jobId: null, error: null })
    addToIndex.mutate(path, {
      // Ignore late answers for an add the user has since replaced with another.
      onSuccess: ({ job_id }) =>
        setTracked((current) => (current?.path === path ? { ...current, jobId: job_id } : current)),
      onError: (error) =>
        setTracked((current) =>
          current?.path === path ? { ...current, error: error.message } : current,
        ),
    })
  }

  const requestAdd = (node: TreeNode) => {
    if (node.kind === 'folder') setConfirmFolder(node)
    else submit(node)
  }

  const startScan = () => {
    const path = chosenPath.trim()
    if (path === scannedPath) void scan.refetch()
    else {
      // A folder scanned earlier is still cached; Scan must always hit the disk again.
      queryClient.removeQueries({ queryKey: ['scan', path] })
      setScannedPath(path)
      setSelectedPath(null)
    }
  }

  return (
    <>
      {open && (
        <PanelShell onClose={onClose}>
          {tracked && (
            <IndexBanner
              tracked={tracked}
              job={allJobs.find((job) => job.id === tracked.jobId) ?? null}
              onViewJobs={onViewJobs}
              onDismiss={() => setTracked(null)}
            />
          )}
          <SourceBar
            value={chosenPath}
            onChange={setChosenPath}
            onScan={startScan}
            onRefresh={() => void scan.refetch()}
            onBrowse={() => setPickerOpen(true)}
            recent={recent}
            scanning={scan.isFetching}
            canRefresh={scannedPath !== null}
          />
          <div className={styles.panes}>
            <section className={styles.pane} aria-label="File tree">
              {scannedPath === null ? (
                <EmptyState icon={FolderOpen} message="Choose a source directory and press Scan" />
              ) : scan.isError ? (
                <ErrorCard message={scan.error.message} onRetry={() => void scan.refetch()} />
              ) : scan.isPending ? (
                <EmptyState icon={FolderOpen} message="Scanning…" />
              ) : root ? (
                <>
                  <div className={styles.treeHeader}>
                    <p className={styles.summary} data-testid="scan-summary">
                      {scanSummary(root)}
                    </p>
                    <SearchBox
                      value={query}
                      onChange={setQuery}
                      matches={searching ? (filtered?.matches ?? 0) : null}
                    />
                  </div>
                  {searching && !filtered ? (
                    <EmptyState
                      icon={SearchX}
                      message={`No files or folders match “${query.trim()}”`}
                    />
                  ) : (
                    <TreeView
                      // Remount per search so the matching folders open fresh.
                      key={`${root.path}|${query.trim()}`}
                      root={filtered?.root ?? root}
                      summarySource={root}
                      initialExpanded={filtered?.expanded ?? openToSelection}
                      query={query}
                      selectedPath={selected?.path ?? null}
                      onSelect={(node) => setSelectedPath(node.path)}
                      documentStatus={(path) => findDocument(documentIndex, path)?.status ?? null}
                    />
                  )}
                </>
              ) : null}
            </section>
            <section className={styles.pane} aria-label="Details">
              <DetailsPane
                node={selected}
                onClose={() => setSelectedPath(null)}
                coverage={coverage}
                document={selected ? findDocument(documentIndex, selected.path) : null}
                registered={selected ? countInside(documentIndex, selected.path) : 0}
                submitting={addToIndex.isPending && addToIndex.variables === selected?.path}
                onAddToIndex={requestAdd}
                onShowInIndex={onShowInCorpus}
              />
            </section>
          </div>
        </PanelShell>
      )}

      <AddFolderDialog
        folder={confirmFolder}
        documentCount={confirmFolder ? countDocuments(confirmFolder) : 0}
        alreadyAdded={confirmFolder ? countInside(documentIndex, confirmFolder.path) : 0}
        onConfirm={() => {
          if (confirmFolder) submit(confirmFolder)
          setConfirmFolder(null)
        }}
        onCancel={() => setConfirmFolder(null)}
      />
      <FolderPickerDialog
        open={pickerOpen}
        initialPath={chosenPath.trim() || scannedPath}
        onSelect={(path) => {
          setChosenPath(path)
          setPickerOpen(false)
        }}
        onCancel={() => setPickerOpen(false)}
      />
    </>
  )
}

function PanelShell({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null)

  // Focus the close button on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => opener?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A dialog opened from the panel (folder picker, confirmation) handles its own Escape.
      const modals = document.querySelectorAll('[role="dialog"][aria-modal="true"]')
      if (event.key === 'Escape' && modals.length === 1) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-files-title"
        className={styles.panel}
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.header}>
          <div>
            <h2 id="add-files-title" className={styles.title}>
              Add files
            </h2>
            <p className={styles.subtitle}>
              Pick files or folders on your disks to add to the corpus.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="Close Add files"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  )
}
