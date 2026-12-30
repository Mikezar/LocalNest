import type { Job, JobKind, JobStatus } from '../api/types'

const ACTIVE: ReadonlySet<JobStatus> = new Set(['queued', 'running'])

export function isActive(job: Pick<Job, 'status'>): boolean {
  return ACTIVE.has(job.status)
}

export const STATUS_LABELS: Record<JobStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
}

export const STATUS_HINTS: Record<JobStatus, string> = {
  queued: 'Waiting to start',
  running: 'In progress',
  completed: 'Finished successfully',
  failed: 'Stopped because of an error',
}

export const KIND_LABELS: Record<JobKind, string> = {
  scan: 'Add files',
  index: 'Index files',
  sync: 'Sync files',
}

export const KIND_HINTS: Record<JobKind, string> = {
  scan: 'Saves the details of the selected files for later indexing and sync',
  index: 'Indexes the content of added files',
  sync: 'Checks every added file for changes on disk',
}

/** True while a sync of the corpus is queued or running. */
export function isSyncing(jobs: readonly Pick<Job, 'kind' | 'status'>[] | undefined): boolean {
  return jobs?.some((job) => job.kind === 'sync' && isActive(job)) ?? false
}

/** The path a job works on, if its payload has one. */
export function jobPath(job: Pick<Job, 'payload'>): string | null {
  const path = job.payload.path
  return typeof path === 'string' && path !== '' ? path : null
}

/** The index an index job builds, if its payload names one. */
export function jobIndexId(job: Pick<Job, 'payload'>): string | null {
  const id = job.payload.index_id
  return typeof id === 'string' && id !== '' ? id : null
}

/** Last segment of a Windows or POSIX path, e.g. "Notes.txt" or "C:". */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean)
  return parts.at(-1) ?? path
}

/**
 * The backend reports resolved Windows paths ("C:\Docs\A"); the tree uses "C:/Docs/A".
 * Compare them like Windows does: separators and case don't matter. This also matches
 * the backend's document `path_key` (resolved, POSIX separators, case-folded).
 */
export function normalize(path: string): string {
  return path.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
}

export function isSameOrInside(path: string, folder: string): boolean {
  const p = normalize(path)
  const f = normalize(folder)
  return p === f || p.startsWith(`${f}/`)
}

/** How a path relates to the added files, according to the jobs that touched it. */
export interface Coverage {
  job: Job
  /** True when the job was for this exact path, false when for a folder containing it. */
  direct: boolean
}

/** The newest job whose path is `path` itself or a folder that contains it. */
export function coverageFor(jobs: readonly Job[], path: string): Coverage | null {
  let newest: Job | null = null
  for (const job of jobs) {
    const target = jobPath(job)
    if (job.kind !== 'scan' || target === null || !isSameOrInside(path, target)) continue
    if (newest === null || job.created_at > newest.created_at) newest = job
  }
  if (newest === null) return null
  return { job: newest, direct: normalize(jobPath(newest) ?? '') === normalize(path) }
}

/** "< 1 s", "3 s", "2 min 5 s", or null when the job hasn't finished. */
export function formatDuration(job: Pick<Job, 'started_at' | 'finished_at'>): string | null {
  if (!job.started_at || !job.finished_at) return null
  const ms = Date.parse(job.finished_at) - Date.parse(job.started_at)
  if (!Number.isFinite(ms) || ms < 0) return null
  if (ms < 1000) return '< 1 s'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}
