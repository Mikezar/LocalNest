import { ListChecks, LoaderCircle, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { useJobs } from '../../hooks/useJobs'
import { isActive } from '../../lib/jobs'
import { JobsPanel } from '../JobsPanel/JobsPanel'
import styles from './JobsDrawer.module.css'

/** The top-bar pill: shows running jobs from every page and opens the list. */
export function JobsButton({ onOpen }: { onOpen(): void }) {
  const jobs = useJobs()
  const running = jobs.data?.filter(isActive).length ?? 0

  return (
    <button
      type="button"
      className={styles.pill}
      data-active={running > 0 ? 'true' : undefined}
      onClick={onOpen}
      aria-haspopup="dialog"
    >
      {running > 0 ? (
        <>
          <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />
          {running === 1 ? '1 job running' : `${running} jobs running`}
        </>
      ) : (
        <>
          <ListChecks size={16} aria-hidden="true" />
          Jobs
        </>
      )}
    </button>
  )
}

/** The job list in a panel that slides over the page from the right. */
export function JobsDrawer({ open, onClose }: { open: boolean; onClose(): void }) {
  if (!open) return null
  return <DrawerContent onClose={onClose} />
}

function DrawerContent({ onClose }: { onClose(): void }) {
  const closeRef = useRef<HTMLButtonElement>(null)

  // Focus the close button on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => opener?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jobs"
        className={styles.drawer}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close jobs"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <JobsPanel />
      </div>
    </div>
  )
}
