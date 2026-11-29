import {
  CircleAlert,
  CircleCheck,
  CircleCheckBig,
  CircleX,
  Clock,
  FileQuestion,
  LoaderCircle,
  type LucideIcon,
} from 'lucide-react'

import type { DocumentStatus, JobStatus } from '../../api/types'
import { DOCUMENT_STATUS_HINTS, DOCUMENT_STATUS_LABELS } from '../../lib/documents'
import { STATUS_HINTS, STATUS_LABELS } from '../../lib/jobs'
import styles from './StatusBadge.module.css'

export type Tone = 'idle' | 'active' | 'done' | 'warning' | 'failed'

interface StatusBadgeProps {
  tone: Tone
  icon: LucideIcon
  label: string
  title?: string
  spin?: boolean
}

/** Icon plus text label, so a status never depends on colour alone. */
export function StatusBadge({ tone, icon: Icon, label, title, spin = false }: StatusBadgeProps) {
  return (
    <span className={styles.badge} data-tone={tone} title={title}>
      <Icon
        size={14}
        className={spin ? `${styles.icon} ${styles.spin}` : styles.icon}
        aria-hidden="true"
      />
      {label}
    </span>
  )
}

const JOB_BADGES: Record<JobStatus, { tone: Tone; icon: LucideIcon }> = {
  queued: { tone: 'idle', icon: Clock },
  running: { tone: 'active', icon: LoaderCircle },
  completed: { tone: 'done', icon: CircleCheck },
  failed: { tone: 'failed', icon: CircleX },
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const { tone, icon } = JOB_BADGES[status]
  return (
    <StatusBadge
      tone={tone}
      icon={icon}
      label={STATUS_LABELS[status]}
      title={STATUS_HINTS[status]}
      spin={status === 'running'}
    />
  )
}

const DOCUMENT_BADGES: Record<DocumentStatus, { tone: Tone; icon: LucideIcon }> = {
  new: { tone: 'idle', icon: CircleCheckBig },
  indexed: { tone: 'done', icon: CircleCheck },
  stale: { tone: 'warning', icon: CircleAlert },
  failed: { tone: 'failed', icon: CircleX },
  missing: { tone: 'failed', icon: FileQuestion },
}

/**
 * Compact icon-only form of a document status, for tree rows. With `labelElsewhere` the
 * spoken label is left out, so the caller can place it, e.g. after the file name.
 */
export function DocumentStatusMark({
  status,
  labelElsewhere = false,
}: {
  status: DocumentStatus
  labelElsewhere?: boolean
}) {
  const { tone, icon: Icon } = DOCUMENT_BADGES[status]
  const label = DOCUMENT_STATUS_LABELS[status]
  return (
    <span
      className={styles.mark}
      data-tone={tone}
      title={`${label}: ${DOCUMENT_STATUS_HINTS[status]}`}
    >
      <Icon size={15} aria-hidden="true" />
      {!labelElsewhere && <span className={styles.srOnly}>{label}</span>}
    </span>
  )
}

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const { tone, icon } = DOCUMENT_BADGES[status]
  return (
    <StatusBadge
      tone={tone}
      icon={icon}
      label={DOCUMENT_STATUS_LABELS[status]}
      title={DOCUMENT_STATUS_HINTS[status]}
    />
  )
}
