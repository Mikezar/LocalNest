import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import type { IndexedDocument } from '../api/types'
import { AddFilesPanel } from '../components/AddFilesPanel/AddFilesPanel'
import { DocumentsPanel } from '../components/DocumentsPanel/DocumentsPanel'
import { DOCUMENTS_KEY } from '../hooks/useDocuments'
import { useJobs } from '../hooks/useJobs'
import { isActive } from '../lib/jobs'
import styles from './CorpusPage.module.css'

export { SCANNED_KEY, SELECTED_KEY } from '../components/AddFilesPanel/AddFilesPanel'

interface CorpusPageProps {
  /** Opens the job list, e.g. from the progress banner. */
  onViewJobs(): void
}

/** The corpus: every added file, plus the Add files panel for bringing in more. */
export function CorpusPage({ onViewJobs }: CorpusPageProps) {
  const queryClient = useQueryClient()
  const jobs = useJobs()
  const [adding, setAdding] = useState(false)
  // Set when Add files links to a file's entry, so the list opens it.
  const [shownDocument, setShownDocument] = useState<string | null>(null)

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

  const startAdding = () => {
    // Cleared so that showing the same file again later still counts as a change.
    setShownDocument(null)
    setAdding(true)
  }

  const showInCorpus = (document: IndexedDocument) => {
    setAdding(false)
    setShownDocument(document.id)
  }

  return (
    <div className={styles.page}>
      <DocumentsPanel highlightId={shownDocument} onAddFiles={startAdding} />
      <AddFilesPanel
        open={adding}
        onClose={() => setAdding(false)}
        onViewJobs={onViewJobs}
        onShowInCorpus={showInCorpus}
      />
    </div>
  )
}
