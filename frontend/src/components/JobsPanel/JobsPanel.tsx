import { ListChecks } from 'lucide-react'

import type { IndexSetup, Job } from '../../api/types'
import { useIndexes } from '../../hooks/useIndexes'
import { useJobs } from '../../hooks/useJobs'
import { formatDate } from '../../lib/format'
import {
  baseName,
  formatDuration,
  isActive,
  jobIndexId,
  jobPath,
  KIND_HINTS,
  KIND_LABELS,
} from '../../lib/jobs'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { JobStatusBadge } from '../StatusBadge/StatusBadge'
import { RefreshButton } from '../RefreshButton/RefreshButton'
import styles from '../../styles/tablePanel.module.css'

interface JobItem {
  name: string
  detail: string | null
}

/** What a job works on: a scan's folder or file, an index job's index, a sync's whole corpus. */
function jobItem(job: Job, indexes: IndexSetup[] | undefined): JobItem {
  if (job.kind === 'sync') return { name: 'Corpus', detail: 'Every added file' }
  const path = jobPath(job)
  if (path) return { name: baseName(path), detail: path }
  const indexId = jobIndexId(job)
  if (indexId) {
    const index = indexes?.find((candidate) => candidate.id === indexId)
    if (index) {
      return {
        name: index.name,
        detail: `${index.embedding_model} · ${index.chunk_max_tokens} tokens`,
      }
    }
    // Indexes still loading: say what kind of job it is; loaded and missing: it was deleted.
    return { name: indexes ? 'Deleted index' : 'Index', detail: null }
  }
  return { name: 'Job', detail: null }
}

function JobRow({ job, indexes }: { job: Job; indexes: IndexSetup[] | undefined }) {
  const item = jobItem(job, indexes)
  const duration = formatDuration(job)

  return (
    <tr data-status={job.status}>
      <td>
        <JobStatusBadge status={job.status} />
      </td>
      <td className={styles.main}>
        <div className={styles.name}>{item.name}</div>
        {item.detail && (
          <div className={styles.subline} title={item.detail}>
            {item.detail}
          </div>
        )}
        {job.status === 'failed' && job.error && <div className={styles.error}>{job.error}</div>}
      </td>
      <td className={styles.secondary} title={KIND_HINTS[job.kind]}>
        {KIND_LABELS[job.kind]}
      </td>
      <td className={styles.secondary}>{formatDate(job.created_at)}</td>
      <td className={styles.secondary}>
        {duration ?? (isActive(job) ? (job.status === 'running' ? 'In progress' : 'Waiting') : '—')}
      </td>
    </tr>
  )
}

export function JobsPanel() {
  const jobs = useJobs()
  const indexes = useIndexes()
  const active = jobs.data?.filter(isActive).length ?? 0

  return (
    <section className={styles.panel} aria-labelledby="jobs-title">
      <header className={styles.header}>
        <div>
          <h2 id="jobs-title" className={styles.title}>
            Jobs
          </h2>
          <p className={styles.subtitle}>
            Adding files and building indexes
            {active > 0 && ` · ${active} in progress`}
          </p>
        </div>
        <RefreshButton onRefresh={() => jobs.refetch()} />
      </header>

      {jobs.isPending ? (
        <EmptyState icon={ListChecks} message="Loading jobs…" />
      ) : jobs.isError ? (
        <ErrorCard message={jobs.error.message} onRetry={() => void jobs.refetch()} />
      ) : jobs.data.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          message="No jobs yet. Add files on the Corpus page, or create an index, to start one."
        />
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Status</th>
                  <th scope="col">Item</th>
                  <th scope="col">Type</th>
                  <th scope="col">Added</th>
                  <th scope="col">Duration</th>
                </tr>
              </thead>
              <tbody>
                {jobs.data.map((job) => (
                  <JobRow key={job.id} job={job} indexes={indexes.data} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
