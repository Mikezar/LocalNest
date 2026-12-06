import { TriangleAlert } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'

import styles from './ConfirmDialog.module.css'

interface ConfirmDialogProps {
  open: boolean
  title: string
  children: ReactNode
  /** The destructive action, e.g. "Remove model". */
  confirmLabel: string
  /** Shown on the confirm button while the action runs. */
  busyLabel?: string
  busy?: boolean
  /** Why the action failed; the dialog stays open so it can be retried or cancelled. */
  error?: string | null
  onConfirm(): void
  onCancel(): void
}

/** Asks before a destructive action. Focus starts on Cancel, the safe choice. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) return null
  return <DialogContent {...props} />
}

function DialogContent({
  title,
  children,
  confirmLabel,
  busyLabel,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ids = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  // Focus Cancel on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    return () => opener?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [busy, onCancel])

  const trapTab = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || !dialogRef.current) return
    const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const first = focusable[0]
    const last = focusable.at(-1)
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <div className={styles.backdrop} onClick={busy ? undefined : onCancel}>
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-message`}
        className={styles.dialog}
        onKeyDown={trapTab}
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.header}>
          <span className={styles.icon}>
            <TriangleAlert size={22} aria-hidden="true" />
          </span>
          <div>
            <h2 id={`${ids}-title`} className={styles.title}>
              {title}
            </h2>
            <div id={`${ids}-message`} className={styles.message}>
              {children}
            </div>
          </div>
        </header>

        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}

        <footer className={styles.footer}>
          <button
            ref={cancelRef}
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button type="button" className={styles.danger} disabled={busy} onClick={onConfirm}>
            {busy && busyLabel ? busyLabel : confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  )
}
