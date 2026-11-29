import { CircleCheck, CircleX, Clock, LoaderCircle, X, type LucideIcon } from 'lucide-react'

import type { Job } from '../../api/types'
import styles from './IndexBanner.module.css'

/** The add request the banner follows. */
export interface TrackedAdd {
  name: string
  /** Set once the backend accepted the request. */
  jobId: string | null
  /** Set when the request itself was rejected. */
  error: string | null
}

interface IndexBannerProps {
  tracked: TrackedAdd
  /** The tracked job from the job list, once it shows up there. */
  job: Job | null
  onViewJobs(): void
  onDismiss(): void
}

type Tone = 'active' | 'done' | 'failed'

function describe(tracked: TrackedAdd, job: Job | null): [Tone, LucideIcon, string] {
  const name = `“${tracked.name}”`
  if (tracked.error) return ['failed', CircleX, `Couldn't add ${name}: ${tracked.error}`]
  if (!job || job.status === 'queued') {
    return ['active', tracked.jobId ? Clock : LoaderCircle, `Adding ${name}…`]
  }
  if (job.status === 'running') return ['active', LoaderCircle, `Adding ${name}…`]
  if (job.status === 'completed') return ['done', CircleCheck, `${name} was added.`]
  return ['failed', CircleX, `Couldn't add ${name}: ${job.error ?? 'the job failed.'}`]
}

/** Small, non-blocking feedback after "Add"; details live in the Jobs tab. */
export function IndexBanner({ tracked, job, onViewJobs, onDismiss }: IndexBannerProps) {
  const [tone, Icon, message] = describe(tracked, job)

  return (
    <div className={styles.banner} data-tone={tone} role="status">
      <Icon
        size={18}
        className={Icon === LoaderCircle ? `${styles.icon} ${styles.spin}` : styles.icon}
        aria-hidden="true"
      />
      <span className={styles.message}>{message}</span>
      {(tracked.jobId || job) && (
        <button type="button" className={styles.link} onClick={onViewJobs}>
          View jobs
        </button>
      )}
      <button type="button" className={styles.dismiss} onClick={onDismiss} aria-label="Dismiss">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
