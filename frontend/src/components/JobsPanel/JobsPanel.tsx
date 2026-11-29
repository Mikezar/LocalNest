import { ListChecks, RefreshCw } from 'lucide-react'

import type { Job } from '../../api/types'
import { useJobs } from '../../hooks/useJobs'
import { formatDate } from '../../lib/format'
import {
  baseName,
  formatDuration,
  isActive,
  jobPath,
  KIND_HINTS,
  KIND_LABELS,
} from '../../lib/jobs'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { JobStatusBadge } from '../StatusBadge/StatusBadge'
import styles from '../../styles/tablePanel.module.css'

function JobRow({ job }: { job: Job }) {
  const path = jobPath(job)
  const duration = formatDuration(job)

  return (
    <tr data-status={job.status}>
      <td>
        <JobStatusBadge status={job.status} />
      </td>
      <td className={styles.main}>
        <div className={styles.name}>{path ? baseName(path) : 'Job'}</div>
        {path && (
          <div className={styles.subline} title={path}>
            {path}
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
  const active = jobs.data?.filter(isActive).length ?? 0

  return (
    <section className={styles.panel} aria-labelledby="jobs-title">
      <header className={styles.header}>
        <div>
          <h2 id="jobs-title" className={styles.title}>
            Jobs
          </h2>
          <p className={styles.subtitle}>
            Progress of the files and folders you add.
            {active > 0 && ` ${active} in progress.`}
          </p>
        </div>
        <button type="button" className={styles.button} onClick={() => void jobs.refetch()}>
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </header>

      {jobs.isPending ? (
        <EmptyState icon={ListChecks} message="Loading jobs…" />
      ) : jobs.isError ? (
        <ErrorCard message={jobs.error.message} onRetry={() => void jobs.refetch()} />
      ) : jobs.data.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          message="No jobs yet. Select a file or folder in Browse files and add it."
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
                  <JobRow key={job.id} job={job} />
                ))}
              </tbody>
            </table>
          </div>
          <footer className={styles.footer}>
            {jobs.data.length === 1 ? '1 job' : `${jobs.data.length} jobs`}
          </footer>
        </>
      )}
    </section>
  )
}
