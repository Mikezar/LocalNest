import { CircleCheck, CircleX, Clock } from 'lucide-react'

import type { DocumentIndexStatus } from '../../api/types'
import { formatDate } from '../../lib/format'
import { StatusBadge } from '../StatusBadge/StatusBadge'
import styles from './DocumentIndexes.module.css'

const INDEX_STATUS_BADGES = {
  indexed: <StatusBadge tone="done" icon={CircleCheck} label="Indexed" />,
  pending: <StatusBadge tone="idle" icon={Clock} label="Pending" />,
  failed: <StatusBadge tone="failed" icon={CircleX} label="Failed" />,
} as const

export function DocumentIndexes({ indexes }: { indexes: DocumentIndexStatus[] }) {
  const sorted = [...indexes].sort((a, b) => a.index_name.localeCompare(b.index_name))
  return (
    <section className={styles.indexes} aria-labelledby="document-indexes-title">
      <h3 id="document-indexes-title" className={styles.title}>
        Indexes
      </h3>
      {sorted.length === 0 ? (
        <p className={styles.note}>Not in any index yet.</p>
      ) : (
        <ul className={styles.indexList}>
          {sorted.map((entry) => (
            <li key={entry.index_id} className={styles.indexRow}>
              <span className={styles.indexName}>{entry.index_name}</span>
              {INDEX_STATUS_BADGES[entry.status]}
              {entry.status === 'indexed' && (
                <span className={styles.note}>
                  {entry.chunk_count} {entry.chunk_count === 1 ? 'chunk' : 'chunks'}
                  {entry.indexed_at && ` · ${formatDate(entry.indexed_at)}`}
                </span>
              )}
              {entry.status === 'failed' && entry.error && (
                <p className={styles.indexError}>{entry.error}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
