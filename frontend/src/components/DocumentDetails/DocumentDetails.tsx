import {
  Calendar,
  FileText,
  FolderOpen,
  Info,
  Layers,
  Puzzle,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

import type { DocumentIndexStatus, IndexedDocument } from '../../api/types'
import { formatBytesExact, formatDate } from '../../lib/format'
import { DocumentChunks } from '../DocumentChunks/DocumentChunks'
import { DocumentIndexes } from '../DocumentIndexes/DocumentIndexes'
import { DocumentPreview } from '../DocumentPreview/DocumentPreview'
import { FileIcon } from '../FileIcon/FileIcon'
import { diskIssue } from '../../lib/documents'
import { DocumentIndexingBadge, DocumentStatusBadge } from '../StatusBadge/StatusBadge'
// The same look as the details pane in Browse files.
import styles from '../DetailsPane/DetailsPane.module.css'
import local from './DocumentDetails.module.css'

interface DocumentDetailsProps {
  document: IndexedDocument
  /** How the document stands in each index; null while loading. */
  indexes: DocumentIndexStatus[] | null
  onClose(): void
  /** Offers to remove the file from the corpus; the pane shows no such button without it. */
  onRemove?(): void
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

type Tab = 'details' | 'chunks' | 'preview'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'details', label: 'Details', icon: Info },
  { id: 'chunks', label: 'Chunks', icon: Puzzle },
  { id: 'preview', label: 'Preview', icon: FileText },
]

/** An added file: where it is, how it stands in each index, how each chunked it, and the file itself. */
export function DocumentDetails({ document, indexes, onClose, onRemove }: DocumentDetailsProps) {
  const [tab, setTab] = useState<Tab>('details')
  const indexedIn = (indexes ?? []).filter((entry) => entry.status === 'indexed')

  return (
    <div className={styles.pane}>
      <header className={styles.header}>
        <FileIcon
          node={{ kind: 'file', name: document.name, extension: document.extension }}
          size={44}
        />
        <div className={styles.heading}>
          <h2 className={styles.name}>{document.name}</h2>
          <div className={styles.kind}>Corpus file</div>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close details">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div role="tablist" className={styles.tabs}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`document-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="document-panel"
            className={styles.tab}
            onClick={() => setTab(id)}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="document-panel" aria-labelledby={`document-tab-${tab}`}>
        {tab === 'chunks' ? (
          <DocumentChunks key={document.id} documentId={document.id} indexes={indexedIn} />
        ) : tab === 'preview' ? (
          <DocumentPreview key={document.id} document={document} />
        ) : (
          <DetailsTab document={document} indexes={indexes} onRemove={onRemove} />
        )}
      </div>
    </div>
  )
}

function DetailsTab({
  document,
  indexes,
  onRemove,
}: {
  document: IndexedDocument
  indexes: DocumentIndexStatus[] | null
  onRemove?(): void
}) {
  return (
    <div className={local.detailsTab}>
      <dl className={styles.fields}>
        <Field icon={FolderOpen} label="Path">
          <span className={styles.path}>{document.display_path}</span>
        </Field>
        <Field icon={Layers} label="Size">
          {formatBytesExact(document.size_bytes)}
        </Field>
        <Field icon={Calendar} label="Modified">
          {formatDate(document.modified_at_disk)}
        </Field>
        <Field icon={Calendar} label="Added">
          {formatDate(document.created_at)}
        </Field>
        <Field icon={Info} label="Status">
          <span className={styles.status}>
            <DocumentIndexingBadge document={document} />
            {diskIssue(document) && <DocumentStatusBadge status={document.status} />}
          </span>
        </Field>
      </dl>

      {indexes && <DocumentIndexes indexes={indexes} />}

      {onRemove && (
        <div className={local.actions}>
          <button type="button" className={local.remove} onClick={onRemove}>
            <Trash2 size={16} aria-hidden="true" />
            Remove from corpus
          </button>
        </div>
      )}
    </div>
  )
}
