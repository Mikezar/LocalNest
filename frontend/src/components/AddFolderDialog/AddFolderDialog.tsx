import { CircleCheck, CornerDownRight, FileText, Folder, Layers, Link2Off } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react'

import styles from './AddFolderDialog.module.css'

interface AddFolderDialogProps {
  /** The folder to confirm, or null when the dialog is closed. */
  folder: { name: string; path: string } | null
  /** Supported documents found under the folder in the current scan. */
  documentCount: number
  /** How many of those are already added; adding the folder skips them. */
  alreadyAdded: number
  onConfirm(): void
  onCancel(): void
}

const documents = (count: number) => (count === 1 ? '1 document' : `${count} documents`)

export function AddFolderDialog(props: AddFolderDialogProps) {
  if (!props.folder) return null
  return <DialogContent {...props} folder={props.folder} />
}

function DialogContent({
  folder,
  documentCount,
  alreadyAdded,
  onConfirm,
  onCancel,
}: AddFolderDialogProps & { folder: { name: string; path: string } }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  // Focus the main action on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    confirmRef.current?.focus()
    return () => opener?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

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

  const toAdd = Math.max(documentCount - alreadyAdded, 0)

  return (
    <div className={styles.backdrop} onClick={onCancel}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-folder-title"
        aria-describedby="add-folder-description"
        className={styles.dialog}
        onKeyDown={trapTab}
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.header}>
          <Folder size={40} className={styles.folderIcon} aria-hidden="true" />
          <div>
            <h2 id="add-folder-title" className={styles.title}>
              Add folder
            </h2>
            <p id="add-folder-description" className={styles.description}>
              Saves the details of every supported document in this folder and its subfolders for
              later indexing and sync.
            </p>
          </div>
        </header>

        <div className={styles.summary}>
          <div className={styles.folderRow}>
            <span className={styles.folderName} title={folder.path}>
              {folder.name}
            </span>
            <span className={styles.count}>{documents(documentCount)} found</span>
          </div>
          <ul className={styles.notes}>
            <li>
              <CornerDownRight size={18} aria-hidden="true" />
              Includes all subfolders
            </li>
            <li>
              <FileText size={18} aria-hidden="true" />
              PDF, Word (.docx), Markdown and text files
            </li>
            <li>
              <Link2Off size={18} aria-hidden="true" />
              Symbolic links and junctions are skipped
            </li>
            {alreadyAdded > 0 && (
              <li>
                <CircleCheck size={18} aria-hidden="true" />
                {documents(alreadyAdded)} already added, these are skipped
              </li>
            )}
          </ul>
          <p className={styles.snapshot}>
            Files you put in this folder later aren't added automatically. Add the folder again to
            include them.
          </p>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={onCancel}>
            Cancel
          </button>
          <button ref={confirmRef} type="button" className={styles.primary} onClick={onConfirm}>
            <Layers size={18} aria-hidden="true" />
            Add {documents(toAdd)}
          </button>
        </footer>
      </div>
    </div>
  )
}
