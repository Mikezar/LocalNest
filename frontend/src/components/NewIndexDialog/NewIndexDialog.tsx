import { Binary, FileText, Layers, Plus, Scissors } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

import { useCreateIndex, useModels } from '../../hooks/useIndexes'
import { chunkSizesFor, findModel, languagesLabel, suggestedName } from '../../lib/indexes'
import styles from './NewIndexDialog.module.css'

interface NewIndexDialogProps {
  open: boolean
  onClose(): void
}

export function NewIndexDialog({ open, onClose }: NewIndexDialogProps) {
  if (!open) return null
  return <DialogContent onClose={onClose} />
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled)'

function DialogContent({ onClose }: { onClose(): void }) {
  const models = useModels()
  const create = useCreateIndex()
  const dialogRef = useRef<HTMLFormElement>(null)
  const ids = useId()

  const [modelId, setModelId] = useState<string | null>(null)
  const [chunkChoice, setChunkChoice] = useState<number | null>(null)
  const [name, setName] = useState<string | null>(null)

  // Until the user picks or types something, follow the first model and its largest chunk size.
  const model = findModel(models.data, modelId ?? models.data?.[0]?.id ?? '')
  const chunkSizes = chunkSizesFor(model)
  const chunkTokens = chunkChoice ?? chunkSizes.at(-1) ?? null
  const shownName = name ?? (chunkTokens ? suggestedName(model, chunkTokens) : '')
  const canSubmit = model !== null && chunkTokens !== null && shownName.trim() !== ''

  // Focus the first field on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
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

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!canSubmit || !model || chunkTokens === null) return
    create.mutate(
      { name: shownName.trim(), embedding_model: model.id, chunk_max_tokens: chunkTokens },
      { onSuccess: onClose },
    )
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-description`}
        className={styles.dialog}
        onKeyDown={trapTab}
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
        noValidate
      >
        <header className={styles.header}>
          <Layers size={36} className={styles.icon} aria-hidden="true" />
          <div>
            <h2 id={`${ids}-title`} className={styles.title}>
              New index
            </h2>
            <p id={`${ids}-description`} className={styles.description}>
              Every document in your corpus goes through the same steps. Two indexes that differ in
              model or chunk size return different search results, so you can compare them.
            </p>
          </div>
        </header>

        <ol className={styles.pipeline} aria-label="How this index processes a document">
          <li className={styles.stage}>
            <FileText size={20} aria-hidden="true" />
            <span className={styles.stageTitle}>Document</span>
            <span className={styles.stageNote}>PDF, Word, Markdown, text</span>
          </li>
          <li className={styles.stage}>
            <Scissors size={20} aria-hidden="true" />
            <span className={styles.stageTitle}>Chunks</span>
            <span className={styles.stageNote}>
              {chunkTokens ? `up to ${chunkTokens} tokens each` : 'split into pieces'}
            </span>
          </li>
          <li className={styles.stage}>
            <Binary size={20} aria-hidden="true" />
            <span className={styles.stageTitle}>Vectors</span>
            <span className={styles.stageNote}>
              {model
                ? `${model.dimensions} numbers per chunk, by ${model.display_name}`
                : 'one per chunk'}
            </span>
          </li>
        </ol>

        {models.isPending ? (
          <p className={styles.note}>Loading models…</p>
        ) : models.isError ? (
          <p role="alert" className={styles.error}>
            Couldn't load the models: {models.error.message}
          </p>
        ) : (
          <div className={styles.fields}>
            <div className={styles.field}>
              <label htmlFor={`${ids}-model`} className={styles.label}>
                Embedding model
              </label>
              <select
                id={`${ids}-model`}
                aria-describedby={`${ids}-model-hint`}
                value={model?.id ?? ''}
                onChange={(event) => {
                  setModelId(event.target.value)
                  setChunkChoice(null)
                }}
              >
                {models.data.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.display_name}
                  </option>
                ))}
              </select>
              {model && (
                <span id={`${ids}-model-hint`} className={styles.hint}>
                  {languagesLabel(model.languages)} · {model.dimensions} dimensions
                </span>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor={`${ids}-chunk`} className={styles.label}>
                Chunk size (tokens)
              </label>
              <select
                id={`${ids}-chunk`}
                aria-describedby={`${ids}-chunk-hint`}
                value={chunkTokens ?? ''}
                onChange={(event) => setChunkChoice(Number(event.target.value))}
              >
                {chunkSizes.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <span id={`${ids}-chunk-hint`} className={styles.hint}>
                {chunkSizes.length > 0
                  ? 'Smaller chunks give more precise hits, larger ones keep more context.'
                  : 'This model takes no chunk size LocalNest offers.'}
              </span>
            </div>

            <div className={styles.field}>
              <label htmlFor={`${ids}-name`} className={styles.label}>
                Name
              </label>
              <input
                id={`${ids}-name`}
                type="text"
                value={shownName}
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
        )}

        {create.isError && (
          <p role="alert" className={styles.error}>
            {create.error.message}
          </p>
        )}

        <footer className={styles.footer}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primary}
            disabled={!canSubmit || create.isPending}
          >
            <Plus size={18} aria-hidden="true" />
            {create.isPending ? 'Creating…' : 'Create index'}
          </button>
        </footer>
      </form>
    </div>
  )
}
