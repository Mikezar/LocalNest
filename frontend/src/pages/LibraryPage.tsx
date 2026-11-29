import { useQueryClient } from '@tanstack/react-query'
import type { IndexedDocument } from '../api/types'
import { FolderOpen, SearchX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { AddFolderDialog } from '../components/AddFolderDialog/AddFolderDialog'
import { DetailsPane } from '../components/DetailsPane/DetailsPane'
import { DocumentsPanel } from '../components/DocumentsPanel/DocumentsPanel'
import { EmptyState } from '../components/EmptyState/EmptyState'
import { FolderPickerDialog } from '../components/FolderPickerDialog/FolderPickerDialog'
import { ErrorCard } from '../components/ErrorCard/ErrorCard'
import { IndexBanner, type TrackedAdd } from '../components/IndexBanner/IndexBanner'
import { JobsPanel } from '../components/JobsPanel/JobsPanel'
import { LibraryTabs } from '../components/LibraryTabs/LibraryTabs'
import { panelId, tabId, type LibraryTab } from '../components/LibraryTabs/tabs'
import { SearchBox } from '../components/SearchBox/SearchBox'
import { SourceBar } from '../components/SourceBar/SourceBar'
import { TreeView } from '../components/TreeView/TreeView'
import { DOCUMENTS_KEY, useDocuments } from '../hooks/useDocuments'
import { useAddToIndex, useJobs } from '../hooks/useJobs'
import { useRecentFolders } from '../hooks/useRecentFolders'
import { useScan } from '../hooks/useScan'
import { isStringOrNull, useStoredState } from '../hooks/useStoredState'
import { countInside, findDocument, indexByPath } from '../lib/documents'
import { coverageFor, isActive } from '../lib/jobs'
import { formatBytes } from '../lib/format'
import { filterTree } from '../lib/search'
import {
  ancestorsOf,
  buildRoot,
  countDocuments,
  countFolders,
  findNode,
  totalSize,
  type TreeNode,
} from '../lib/tree'
import styles from './LibraryPage.module.css'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** "12 documents · 3 folders · 7.3 MB" for the scanned tree. */
function scanSummary(root: TreeNode): string {
  return [
    plural(countDocuments(root), 'document'),
    plural(countFolders(root), 'folder'),
    formatBytes(totalSize(root)),
  ].join(' · ')
}

export const SCANNED_KEY = 'localnest.browse.scannedPath'
export const SELECTED_KEY = 'localnest.browse.selectedPath'
export const TAB_KEY = 'localnest.library.tab'

const isLibraryTab = (value: unknown): value is LibraryTab =>
  value === 'browse' || value === 'documents' || value === 'jobs'

export function LibraryPage() {
  // The scanned folder, selection and tab survive a page reload; the scan reruns on load.
  const [scannedPath, setScannedPath] = useStoredState(SCANNED_KEY, null, isStringOrNull)
  const [selectedPath, setSelectedPath] = useStoredState(SELECTED_KEY, null, isStringOrNull)
  const [chosenPath, setChosenPath] = useState(() => scannedPath ?? '')
  const [pickerOpen, setPickerOpen] = useState(false)
  const queryClient = useQueryClient()
  const { recent, add } = useRecentFolders()
  const scan = useScan(scannedPath)

  const root: TreeNode | null = useMemo(
    () => (scannedPath && scan.data ? buildRoot(scannedPath, scan.data) : null),
    [scannedPath, scan.data],
  )

  // Look the selection up in the latest scan so Refresh never shows stale details.
  const selected = useMemo(
    () => (root && selectedPath ? findNode(root, selectedPath) : null),
    [root, selectedPath],
  )

  // When the tree (re)mounts, e.g. after a reload, open the folders down to the selection.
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

  const [tab, setTab] = useStoredState<LibraryTab>(TAB_KEY, 'browse', isLibraryTab)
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

  // A job that finishes while the page is open may have registered documents; reload them.
  const finishedJobs = jobs.data ? jobs.data.filter((job) => !isActive(job)).length : null
  const seenFinished = useRef<number | null>(null)
  useEffect(() => {
    if (finishedJobs === null) return
    const previous = seenFinished.current
    seenFinished.current = finishedJobs
    if (previous !== null && finishedJobs > previous) {
      void queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY })
    }
  }, [finishedJobs, queryClient])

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

  // Set when Browse links to a file's entry; any manual tab switch clears it.
  const [highlightedDocument, setHighlightedDocument] = useState<string | null>(null)

  const changeTab = (next: LibraryTab) => {
    setHighlightedDocument(null)
    setTab(next)
  }

  const showInIndex = (document: IndexedDocument) => {
    setTab('documents')
    setHighlightedDocument(document.id)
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
    <div className={styles.page}>
      <h1 className={styles.title}>
        <FolderOpen size={26} aria-hidden="true" />
        Storage
      </h1>
      <LibraryTabs active={tab} onChange={changeTab} activeJobs={allJobs.filter(isActive).length} />

      {/* Browse stays mounted while hidden, so the tree, selection and search survive tab switches. */}
      <div
        role="tabpanel"
        id={panelId('browse')}
        aria-labelledby={tabId('browse')}
        hidden={tab !== 'browse'}
        className={styles.panel}
      >
        {tracked && (
          <IndexBanner
            tracked={tracked}
            job={allJobs.find((job) => job.id === tracked.jobId) ?? null}
            onViewJobs={() => changeTab('jobs')}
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
              onShowInIndex={showInIndex}
            />
          </section>
        </div>
      </div>

      <div
        role="tabpanel"
        id={panelId('documents')}
        aria-labelledby={tabId('documents')}
        hidden={tab !== 'documents'}
        className={styles.panel}
      >
        {tab === 'documents' && <DocumentsPanel highlightId={highlightedDocument} />}
      </div>

      <div
        role="tabpanel"
        id={panelId('jobs')}
        aria-labelledby={tabId('jobs')}
        hidden={tab !== 'jobs'}
        className={styles.panel}
      >
        {tab === 'jobs' && <JobsPanel />}
      </div>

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
    </div>
  )
}
