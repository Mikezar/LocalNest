import { Puzzle } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

import type { DocumentChunk, DocumentIndexStatus } from '../../api/types'
import { useDocumentChunks } from '../../hooks/useDocumentChunks'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import styles from './DocumentChunks.module.css'

interface DocumentChunksProps {
  documentId: string
  /** The indexes this document is indexed in; the picker offers only these. */
  indexes: DocumentIndexStatus[]
}

/** Whether the clamped element hides some of its text. Re-checked when its width changes. */
function useIsCutOff(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [cutOff, setCutOff] = useState(false)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !active) return
    const measure = () => setCutOff(element.scrollHeight > element.clientHeight)
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    return () => observer?.disconnect()
  }, [ref, active])
  return cutOff
}

function Chunk({ chunk }: { chunk: DocumentChunk }) {
  const [expanded, setExpanded] = useState(false)
  const textRef = useRef<HTMLParagraphElement>(null)
  // Measured only while clamped: once expanded, nothing is hidden, but "Show less" stays.
  const cutOff = useIsCutOff(textRef, !expanded)

  return (
    <li className={styles.chunk}>
      <div className={styles.meta}>
        <span className={styles.ordinal}>#{chunk.ordinal + 1}</span>
        {chunk.headings.length > 0 && (
          <span className={styles.headings}>{chunk.headings.join(' › ')}</span>
        )}
      </div>
      <p ref={textRef} className={expanded ? styles.text : `${styles.text} ${styles.clamped}`}>
        {chunk.text}
      </p>
      {(expanded || cutOff) && (
        <button type="button" className={styles.more} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </li>
  )
}

/** How one index cut the document into chunks. Switching index shows another chunk size. */
export function DocumentChunks({ documentId, indexes }: DocumentChunksProps) {
  const options = [...indexes].sort((a, b) => a.index_name.localeCompare(b.index_name))
  const [indexId, setIndexId] = useState(options[0]?.index_id ?? null)
  const chunks = useDocumentChunks(indexId, documentId)

  if (options.length === 0) {
    return (
      <EmptyState
        icon={Puzzle}
        message="Not indexed yet. Chunks appear once an index has processed this file."
      />
    )
  }

  return (
    <div className={styles.chunks}>
      <div className={styles.toolbar}>
        <label className={styles.picker}>
          Index
          <select value={indexId ?? ''} onChange={(event) => setIndexId(event.target.value)}>
            {options.map((option) => (
              <option key={option.index_id} value={option.index_id}>
                {option.index_name}
              </option>
            ))}
          </select>
        </label>
        {chunks.data && (
          <span className={styles.count}>
            {chunks.data.length} {chunks.data.length === 1 ? 'chunk' : 'chunks'}
          </span>
        )}
      </div>

      {chunks.isPending ? (
        <EmptyState icon={Puzzle} message="Loading chunks…" />
      ) : chunks.isError ? (
        <ErrorCard message={chunks.error.message} onRetry={() => void chunks.refetch()} />
      ) : chunks.data.length === 0 ? (
        <EmptyState icon={Puzzle} message="This file has no text to chunk." />
      ) : (
        <ol className={styles.list}>
          {chunks.data.map((chunk) => (
            <Chunk key={chunk.chunk_id} chunk={chunk} />
          ))}
        </ol>
      )}
    </div>
  )
}
