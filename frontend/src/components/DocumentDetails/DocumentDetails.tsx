import { Calendar, FolderOpen, Info, Layers, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import type { DocumentIndexStatus, IndexedDocument } from '../../api/types'
import { formatBytesExact, formatDate } from '../../lib/format'
import { DocumentIndexes } from '../DocumentIndexes/DocumentIndexes'
import { FileIcon } from '../FileIcon/FileIcon'
import { diskIssue } from '../../lib/documents'
import { DocumentIndexingBadge, DocumentStatusBadge } from '../StatusBadge/StatusBadge'
// The same look as the details pane in Browse files.
import styles from '../DetailsPane/DetailsPane.module.css'

interface DocumentDetailsProps {
  document: IndexedDocument
  /** How the document stands in each index; null while loading. */
  indexes: DocumentIndexStatus[] | null
  onClose(): void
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

/** An added file: where it is, and how it stands in each index. */
export function DocumentDetails({ document, indexes, onClose }: DocumentDetailsProps) {
  return (
    <div className={styles.pane}>
      <header className={styles.header}>
        <FileIcon
          node={{ kind: 'file', name: document.name, extension: document.extension }}
          size={44}
        />
        <div className={styles.heading}>
          <h2 className={styles.name}>{document.name}</h2>
          <div className={styles.kind}>Added document</div>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close details">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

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
    </div>
  )
}
