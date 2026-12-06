import { Check, Plus, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'

import type { HubModel } from '../../api/types'
import { useAddModel, useHubSearch } from '../../hooks/useModels'
import { formatBytes } from '../../lib/format'
import {
  formatCount,
  formatLicense,
  formatParameters,
  modelLanguages,
  SEARCH_LANGUAGES,
} from '../../lib/models'
import styles from './AddModelDialog.module.css'

interface AddModelDialogProps {
  open: boolean
  onClose(): void
}

export function AddModelDialog({ open, onClose }: AddModelDialogProps) {
  if (!open) return null
  return <DialogContent onClose={onClose} />
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled)'
/**
 * The filters the backend applies to every search (embedding_models/suitability.py and hub.py).
 * Keep in sync with those constants.
 */
const SEARCH_LIMITS = [
  'sentence-transformers models',
  'Embedding tasks: sentence similarity or feature extraction',
  'Licence: Apache 2.0 or MIT',
  'Not gated, no custom code',
  'At most 600M parameters',
]

/** Wait for a pause in typing before asking Hugging Face. */
const TYPING_DELAY_MS = 300

/** The backend needs at least 2 characters; shorter text searches without a name filter. */
const searchText = (value: string) => (value.trim().length >= 2 ? value.trim() : '')

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function DialogContent({ onClose }: { onClose(): void }) {
  const ids = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [language, setLanguage] = useState('')
  const query = useDebounced(searchText(text), TYPING_DELAY_MS)
  const results = useHubSearch(query, language)
  const add = useAddModel()
  const [added, setAdded] = useState<string | null>(null)

  // Focus the search field on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>('input')?.focus()
    return () => opener?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const trapTab = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || !dialogRef.current) return
    const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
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

  const addModel = (model: HubModel) => {
    setAdded(null)
    add.mutate({ name: model.name }, { onSuccess: () => setAdded(model.display_name) })
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-description`}
        className={styles.dialog}
        onKeyDown={trapTab}
        onClick={(event) => event.stopPropagation()}
      >
        <header className={styles.header}>
          <h2 id={`${ids}-title`} className={styles.title}>
            Add model
          </h2>
          <p id={`${ids}-description`} className={styles.description}>
            Search Hugging Face for embedding models. Results are limited to:
          </p>
          <ul className={styles.limits} aria-label="Search limits">
            {SEARCH_LIMITS.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </header>

        <div className={styles.filters}>
          <div className={styles.field}>
            <label htmlFor={`${ids}-query`} className={styles.label}>
              Model name or author
            </label>
            <div className={styles.searchBox}>
              <Search size={16} aria-hidden="true" />
              <input
                id={`${ids}-query`}
                type="search"
                value={text}
                placeholder="e5, bge, MiniLM…"
                maxLength={100}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor={`${ids}-language`} className={styles.label}>
              Language
            </label>
            <select
              id={`${ids}-language`}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              <option value="">Any language</option>
              {SEARCH_LANGUAGES.map(({ code, label }) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {added && (
          <p role="status" className={styles.added}>
            Added {added}. It downloads the first time an index that uses it is built.
          </p>
        )}
        {add.isError && (
          <p role="alert" className={styles.error}>
            {add.error.message}
          </p>
        )}

        <div className={styles.results} aria-busy={results.isFetching}>
          {results.isPending ? (
            <p className={styles.note}>Searching Hugging Face…</p>
          ) : results.isError ? (
            <p role="alert" className={styles.error}>
              {results.error.message}
            </p>
          ) : results.data.length === 0 ? (
            <p className={styles.note}>No suitable models match. Try another name or language.</p>
          ) : (
            <ul className={styles.list} aria-label="Search results">
              {results.data.map((model) => (
                <ResultRow
                  key={model.name}
                  model={model}
                  adding={add.isPending && add.variables.name === model.name}
                  busy={add.isPending}
                  onAdd={() => addModel(model)}
                />
              ))}
            </ul>
          )}
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  )
}

interface ResultRowProps {
  model: HubModel
  adding: boolean
  busy: boolean
  onAdd(): void
}

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className={styles.stat}>
      <dt>{label}</dt>
      <dd title={title}>{value}</dd>
    </div>
  )
}

function ResultRow({ model, adding, busy, onAdd }: ResultRowProps) {
  return (
    <li className={styles.result}>
      <div className={styles.resultText}>
        <div className={styles.resultName}>{model.display_name}</div>
        <div className={styles.resultId}>{model.name}</div>
        <dl className={styles.stats}>
          <Stat label="Downloads" value={formatCount(model.downloads)} />
          <Stat label="Size" value={model.size_bytes ? formatBytes(model.size_bytes) : 'Unknown'} />
          <Stat label="Parameters" value={formatParameters(model.parameters) ?? 'Unknown'} />
          <Stat label="Licence" value={formatLicense(model.license)} />
          <Stat
            label="Languages"
            value={modelLanguages(model.languages)}
            title={model.languages.join(', ')}
          />
        </dl>
      </div>
      {model.already_added ? (
        <span className={styles.addedTag}>
          <Check size={15} aria-hidden="true" />
          Added
        </span>
      ) : (
        <button
          type="button"
          className={styles.add}
          disabled={busy}
          aria-label={`Add ${model.display_name}`}
          onClick={onAdd}
        >
          <Plus size={15} aria-hidden="true" />
          {adding ? 'Adding…' : 'Add'}
        </button>
      )}
    </li>
  )
}
