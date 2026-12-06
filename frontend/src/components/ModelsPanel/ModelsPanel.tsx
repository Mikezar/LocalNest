import { Boxes, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'

import type { EmbeddingModel } from '../../api/types'
import { useModels } from '../../hooks/useIndexes'
import { useDeleteModel } from '../../hooks/useModels'
import { formatBytes } from '../../lib/format'
import { formatLicense, modelLanguages } from '../../lib/models'
import { AddModelDialog } from '../AddModelDialog/AddModelDialog'
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import table from '../../styles/tablePanel.module.css'
import styles from './ModelsPanel.module.css'

/** Why Remove is unavailable, or null when the model can be removed. */
function removeBlocker(model: EmbeddingModel): string | null {
  if (model.is_builtin) return 'Built-in models can’t be removed'
  if (model.index_count > 0) return 'Delete the indexes that use this model first'
  return null
}

interface ModelRowProps {
  model: EmbeddingModel
  onRemove(): void
}

function ModelRow({ model, onRemove }: ModelRowProps) {
  const blocker = removeBlocker(model)
  const usedBy =
    model.index_count === 0
      ? 'Not used'
      : `${model.index_count} ${model.index_count === 1 ? 'index' : 'indexes'}`

  return (
    <tr>
      <td className={styles.modelCell}>
        <div className={styles.title}>
          <span className={table.name}>{model.display_name}</span>
          {model.is_builtin && <span className={styles.builtin}>Built-in</span>}
        </div>
        <div className={table.subline}>
          {model.name} · revision {model.revision.slice(0, 7)}
        </div>
      </td>
      <td className={table.secondary}>{modelLanguages(model.languages)}</td>
      <td className={table.secondary}>{model.dimensions}</td>
      <td className={table.secondary}>{model.max_tokens}</td>
      <td className={table.secondary}>{formatBytes(model.size_bytes)}</td>
      <td className={table.secondary}>{formatLicense(model.license)}</td>
      <td className={table.secondary}>{usedBy}</td>
      <td className={styles.actions}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Remove ${model.display_name}`}
          title={blocker ?? 'Remove model'}
          disabled={blocker !== null}
          onClick={onRemove}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </td>
    </tr>
  )
}

export function ModelsPanel() {
  const models = useModels()
  const remove = useDeleteModel()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<EmbeddingModel | null>(null)

  const closeRemove = () => {
    setRemoving(null)
    remove.reset()
  }

  return (
    <section className={table.panel} aria-labelledby="models-title">
      <header className={table.header}>
        <div>
          <h2 id="models-title" className={table.title}>
            Embedding models
          </h2>
          <p className={table.subtitle}>
            Models are downloaded the first time an index that uses them is built
          </p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={table.button} onClick={() => void models.refetch()}>
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
          <button type="button" className={styles.primary} onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" />
            Add model
          </button>
        </div>
      </header>

      {models.isPending ? (
        <EmptyState icon={Boxes} message="Loading models…" />
      ) : models.isError ? (
        <ErrorCard message={models.error.message} onRetry={() => void models.refetch()} />
      ) : (
        <>
          <div className={table.tableWrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col">Languages</th>
                  <th scope="col">Dimensions</th>
                  <th scope="col">Max tokens</th>
                  <th scope="col">Size</th>
                  <th scope="col">Licence</th>
                  <th scope="col">Used by</th>
                  <th scope="col">
                    <span className={styles.srOnly}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {models.data.map((model) => (
                  <ModelRow key={model.id} model={model} onRemove={() => setRemoving(model)} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <AddModelDialog open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog
        open={removing !== null}
        title="Remove model?"
        confirmLabel="Remove model"
        busyLabel="Removing…"
        busy={remove.isPending}
        error={remove.isError ? `Couldn't remove the model: ${remove.error.message}` : null}
        onConfirm={() => removing && remove.mutate(removing.id, { onSuccess: closeRemove })}
        onCancel={closeRemove}
      >
        <p>
          <strong>{removing?.display_name}</strong> will no longer be offered for new indexes.
        </p>
        <p>You can add it again from Hugging Face at any time.</p>
      </ConfirmDialog>
    </section>
  )
}
