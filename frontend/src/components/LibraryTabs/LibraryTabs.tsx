import { CircleCheck, FolderTree, type LucideIcon } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'

import styles from './LibraryTabs.module.css'
import { panelId, tabId, type LibraryTab } from './tabs'

const TABS: { id: LibraryTab; label: string; icon: LucideIcon }[] = [
  { id: 'browse', label: 'Browse files', icon: FolderTree },
  { id: 'documents', label: 'Corpus files', icon: CircleCheck },
]

interface LibraryTabsProps {
  active: LibraryTab
  onChange(tab: LibraryTab): void
  /** How many files are in the corpus, shown on the Corpus files tab once known. */
  addedCount: number | null
}

export function LibraryTabs({ active, onChange, addedCount }: LibraryTabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? TABS.length - 1
              : null
    if (next === null) return
    event.preventDefault()
    onChange(TABS[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div role="tablist" aria-label="Corpus views" className={styles.tabs}>
      {TABS.map(({ id, label, icon: Icon }, index) => (
        <button
          key={id}
          ref={(element) => {
            refs.current[index] = element
          }}
          type="button"
          role="tab"
          id={tabId(id)}
          aria-controls={panelId(id)}
          aria-selected={id === active}
          aria-label={
            id === 'documents' && addedCount !== null ? `${label}, ${addedCount}` : undefined
          }
          tabIndex={id === active ? 0 : -1}
          className={styles.tab}
          onClick={() => onChange(id)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          <Icon size={18} aria-hidden="true" />
          {label}
          {id === 'documents' && addedCount !== null && (
            <span className={styles.count} aria-hidden="true">
              {addedCount}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
