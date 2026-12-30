import { FileQuestion, FileText } from 'lucide-react'

import { documentFileUrl } from '../../api/client'
import type { IndexedDocument } from '../../api/types'
import { useDocumentHtml } from '../../hooks/useDocumentHtml'
import { useDocumentText } from '../../hooks/useDocumentText'
import { diskIssue } from '../../lib/documents'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import styles from './DocumentPreview.module.css'

type PreviewKind = 'pdf' | 'text' | 'docx' | 'none'

const KINDS: Record<string, PreviewKind> = {
  '.pdf': 'pdf',
  '.txt': 'text',
  '.md': 'text',
  '.docx': 'docx',
}

function previewKind(extension: string | null): PreviewKind {
  return KINDS[(extension ?? '').toLowerCase()] ?? 'none'
}

/** The file itself: PDFs in the browser viewer, text as written, Word files rendered. */
export function DocumentPreview({ document }: { document: IndexedDocument }) {
  const missing = diskIssue(document) === 'missing'
  const kind = previewKind(document.extension)
  const text = useDocumentText(document.id, kind === 'text' && !missing)
  const html = useDocumentHtml(document.id, kind === 'docx' && !missing)

  if (missing) {
    return <EmptyState icon={FileQuestion} message="The file is not on disk." />
  }

  if (kind === 'none') {
    return <EmptyState icon={FileText} message="No inline preview for this file type." />
  }

  if (kind === 'pdf') {
    return (
      <iframe
        className={styles.frame}
        src={documentFileUrl(document.id)}
        title={`Preview of ${document.name}`}
      />
    )
  }

  const content = kind === 'text' ? text : html
  if (content.isPending) {
    return <EmptyState icon={FileText} message="Loading preview…" />
  }
  if (content.isError) {
    return <ErrorCard message={content.error.message} onRetry={() => void content.refetch()} />
  }
  if (content.data === '') {
    return <EmptyState icon={FileText} message="This file is empty." />
  }

  if (kind === 'text') {
    return (
      <pre className={styles.text} aria-label="File text">
        {content.data}
      </pre>
    )
  }

  // Mammoth's output, with scripts and unsafe links already stripped in docxToHtml.
  return (
    <div
      className={styles.document}
      aria-label="File text"
      dangerouslySetInnerHTML={{ __html: content.data }}
    />
  )
}
