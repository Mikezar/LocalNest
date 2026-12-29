import {
  ArrowRight,
  Check,
  Plus,
  Calendar,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Copy,
  FileText,
  FolderOpen,
  Hash,
  Info,
  Layers,
  LoaderCircle,
  MousePointerClick,
  Tag,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

import type { IndexedDocument } from '../../api/types'
import { documentTypeLabel, extensionOf, formatBytesExact, formatDate } from '../../lib/format'
import { baseName, isActive, jobPath, type Coverage } from '../../lib/jobs'
import { countDocuments, totalSize, type TreeNode } from '../../lib/tree'
import { EmptyState } from '../EmptyState/EmptyState'
import { FileIcon } from '../FileIcon/FileIcon'
import { DocumentStatusBadge, StatusBadge } from '../StatusBadge/StatusBadge'
import styles from './DetailsPane.module.css'

interface DetailsPaneProps {
  node: TreeNode | null
  onClose(): void
  /** The newest job for this path or a folder containing it. */
  coverage?: Coverage | null
  /** For a file: its entry, if it has been added. */
  document?: IndexedDocument | null
  /** For a folder: how many of its documents are added. */
  registered?: number
  /** A request to add this path is being sent. */
  submitting?: boolean
  onAddToIndex?(node: TreeNode): void
  /** Opens the Corpus files tab at this file's entry. */
  onShowInIndex?(document: IndexedDocument): void
}

interface IndexView {
  badge: ReactNode
  note: string | null
  error: string | null
  /** The file, or some of the folder's files, are already added. */
  added: boolean
  busy: boolean
}

const NOT_ADDED = <StatusBadge tone="idle" icon={CircleDashed} label="Not added" />
const FAILED = <StatusBadge tone="failed" icon={CircleX} label="Failed to add" />

function describeIndex(
  node: TreeNode,
  coverage: Coverage | null,
  document: IndexedDocument | null,
  registered: number,
): IndexView {
  const job = coverage?.job ?? null
  if (job && isActive(job)) {
    const badge = <StatusBadge tone="active" icon={LoaderCircle} label="Adding…" spin />
    return { badge, note: null, error: null, added: false, busy: true }
  }
  const failedError = job?.status === 'failed' ? job.error : null

  if (node.kind !== 'folder') {
    if (document) {
      const badge = <DocumentStatusBadge status={document.status} />
      const note = `Added ${formatDate(document.created_at)}`
      return { badge, note, error: null, added: true, busy: false }
    }
    const badge = job?.status === 'failed' ? FAILED : NOT_ADDED
    return { badge, note: null, error: failedError, added: false, busy: false }
  }

  const total = countDocuments(node)
  if (registered === 0) {
    const badge = job?.status === 'failed' ? FAILED : NOT_ADDED
    return { badge, note: null, error: failedError, added: false, busy: false }
  }
  const complete = registered >= total
  const badge = complete ? (
    <StatusBadge tone="done" icon={CircleCheck} label="Added" />
  ) : (
    <StatusBadge tone="warning" icon={CircleAlert} label="Partly added" />
  )
  const counted = complete
    ? `${registered} ${registered === 1 ? 'document' : 'documents'}`
    : `${registered} of ${total} documents`
  const via = coverage && !coverage.direct ? ` with “${baseName(jobPath(coverage.job) ?? '')}”` : ''
  const note = job ? `${counted}, last added${via} ${formatDate(job.created_at)}` : counted
  return { badge, note, error: null, added: true, busy: false }
}

function IndexStatus({ view }: { view: IndexView }) {
  return (
    <div className={styles.indexing}>
      <span className={styles.label}>Status</span>
      <div className={styles.status}>
        {view.badge}
        {view.note && <span className={styles.statusNote}>{view.note}</span>}
      </div>
      {view.error && <p className={styles.error}>{view.error}</p>}
    </div>
  )
}

function IndexActions({
  node,
  view,
  registered,
  submitting,
  onAddToIndex,
  onShowInIndex,
}: {
  node: TreeNode
  view: IndexView
  /** For a folder: how many of its files are already added. */
  registered: number
  submitting: boolean
  onAddToIndex?(node: TreeNode): void
  onShowInIndex?(): void
}) {
  const isFolder = node.kind === 'folder'
  // Only files are stored: adding a folder adds the files in it that aren't added yet.
  const total = isFolder ? countDocuments(node) : 1
  const remaining = isFolder ? Math.max(total - registered, 0) : view.added ? 0 : 1
  const fileAdded = !isFolder && view.added
  const allAdded = isFolder && total > 0 && remaining === 0
  const busy = submitting || view.busy
  // Shown next to the button only when it isn't obvious why it can't be used.
  const reason =
    total === 0
      ? 'This folder has no supported documents.'
      : busy
        ? 'Wait for the current job to finish.'
        : null
  const disabled = reason !== null || fileAdded || allAdded || !onAddToIndex

  const [Icon, label] = busy
    ? [LoaderCircle, 'Adding…']
    : fileAdded
      ? [Check, 'Added']
      : allAdded
        ? [Check, 'All added']
        : !isFolder
          ? [Plus, 'Add']
          : remaining > 0 && remaining < total
            ? [Plus, `Add ${remaining} new ${remaining === 1 ? 'file' : 'files'}`]
            : [Plus, 'Add folder']

  return (
    <div className={styles.actions}>
      <button
        type="button"
        className={styles.add}
        disabled={disabled}
        aria-describedby={reason ? 'index-action-reason' : undefined}
        onClick={() => onAddToIndex?.(node)}
      >
        <Icon size={16} className={busy ? styles.spin : undefined} aria-hidden="true" />
        {label}
      </button>
      {fileAdded && onShowInIndex && (
        <button type="button" className={styles.view} onClick={onShowInIndex}>
          View in Corpus files
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      )}
      {reason && (
        <span id="index-action-reason" className={styles.reason}>
          {reason}
        </span>
      )}
    </div>
  )
}

function Field({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon
  label: string
  children: ReactNode
}) {
  return (
    <>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>
        <Icon size={18} className={styles.fieldIcon} aria-hidden="true" />
        {children}
      </dd>
    </>
  )
}

export function DetailsPane({
  node,
  onClose,
  coverage = null,
  document = null,
  registered = 0,
  submitting = false,
  onAddToIndex,
  onShowInIndex,
}: DetailsPaneProps) {
  if (!node) {
    return <EmptyState icon={MousePointerClick} message="Select a file or folder to see details" />
  }

  const isFolder = node.kind === 'folder'
  const extension = extensionOf(node)
  const view = describeIndex(node, coverage, document, registered)

  return (
    <div className={styles.pane}>
      <header className={styles.header}>
        <FileIcon node={node} size={44} />
        <div className={styles.heading}>
          <h2 className={styles.name}>{node.name}</h2>
          <div className={styles.kind}>{isFolder ? 'Folder' : 'Document'}</div>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close details">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div role="tablist" className={styles.tabs}>
        <button type="button" role="tab" aria-selected="true" className={styles.tab}>
          <Info size={18} aria-hidden="true" />
          Details
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="false"
          aria-disabled="true"
          title="Coming soon"
          className={styles.tab}
        >
          <FileText size={18} aria-hidden="true" />
          Preview
        </button>
      </div>

      <dl className={styles.fields}>
        <Field icon={FolderOpen} label="Path">
          <span className={styles.path}>{node.path}</span>
          <button
            type="button"
            className={styles.copy}
            onClick={() => void navigator.clipboard.writeText(node.path).catch(() => {})}
            aria-label="Copy path"
            title="Copy path"
          >
            <Copy size={16} aria-hidden="true" />
          </button>
        </Field>
        {isFolder ? (
          <>
            <Field icon={Hash} label="Items">
              {countDocuments(node)}
            </Field>
            <Field icon={Layers} label="Size">
              {formatBytesExact(totalSize(node))}
            </Field>
          </>
        ) : (
          <>
            <Field icon={Layers} label="Size">
              {formatBytesExact(node.size_bytes)}
            </Field>
            <Field icon={Tag} label="Extension">
              {extension || '—'}
            </Field>
          </>
        )}
        <Field icon={Calendar} label="Modified">
          {formatDate(node.modified_at)}
        </Field>
        {!isFolder && (
          <Field icon={FileText} label="Type">
            {documentTypeLabel(extension)}
          </Field>
        )}
      </dl>

      <IndexStatus view={view} />
      <IndexActions
        node={node}
        view={view}
        registered={registered}
        submitting={submitting}
        onAddToIndex={onAddToIndex}
        onShowInIndex={document && onShowInIndex ? () => onShowInIndex(document) : undefined}
      />
    </div>
  )
}
