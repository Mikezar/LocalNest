import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import styles from './EmptyState.module.css'

interface EmptyStateProps {
  icon: LucideIcon
  message: string
  /** An action that gets the user out of the empty state, e.g. an Add button. */
  children?: ReactNode
}

export function EmptyState({ icon: Icon, message, children }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <Icon size={36} aria-hidden="true" />
      <p>{message}</p>
      {children}
    </div>
  )
}
