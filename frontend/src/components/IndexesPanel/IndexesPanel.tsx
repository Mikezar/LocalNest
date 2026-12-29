import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Layers,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'

import type { EmbeddingModel, IndexSetup } from '../../api/types'
import { useDeleteIndex, useIndexes, useModels } from '../../hooks/useIndexes'
import { formatDate } from '../../lib/format'
import { findModel, indexBuildState, languagesLabel } from '../../lib/indexes'
import { EmptyState } from '../EmptyState/EmptyState'
import { ErrorCard } from '../ErrorCard/ErrorCard'
import { NewIndexDialog } from '../NewIndexDialog/NewIndexDialog'
import { StatusBadge } from '../StatusBadge/StatusBadge'
import table from '../../styles/tablePanel.module.css'
import styles from './IndexesPanel.module.css'

function IndexStatus({ index }: { index: IndexSetup }) {
  const { documents_total: total, documents_indexed: indexed, documents_failed: failed } = index
  switch (indexBuildState(index)) {
    case 'empty':
      return (
        <StatusBadge
          tone="idle"
          icon={CircleDashed}
          label="No documents"
          title="Add files to the corpus to build this index"
        />
      )
    case 'building':
      return (
        <StatusBadge
          tone="active"
          icon={LoaderCircle}
          label={`Indexing ${indexed + failed} of ${total}`}
          spin
        />
      )
    case 'partial':
      return (
        <StatusBadge
          tone="warning"
          icon={CircleAlert}
          label={`Built · ${failed} failed`}
          title={`${indexed} of ${total} files indexed; ${failed} couldn't be read`}
        />
      )
    case 'built':
      return (
        <StatusBadge
          tone="done"
          icon={CircleCheck}
          label="Built"
          title={`${total} ${total === 1 ? 'file' : 'files'} indexed`}
        />
      )
  }
}

interface IndexRowProps {
  index: IndexSetup
  model: EmbeddingModel | null
  confirming: boolean
  deleting: boolean
  onAskDelete(): void
  onCancelDelete(): void
  onDelete(): void
}

function IndexRow({
  index,
  model,
  confirming,
  deleting,
  onAskDelete,
  onCancelDelete,
  onDelete,
}: IndexRowProps) {
  return (
    <tr>
      <td className={styles.nameCell}>
        <div className={table.name}>{index.name}</div>
      </td>
      <td className={styles.modelCell}>
        <div className={styles.modelName}>{model?.display_name ?? index.embedding_model}</div>
        <div className={table.subline}>
          {model
            ? `${index.embedding_model} · ${languagesLabel(model.languages)}`
            : 'No longer offered'}
        </div>
      </td>
      <td className={table.secondary}>{index.chunk_max_tokens} tokens</td>
      <td className={table.secondary}>{index.dimension}</td>
      <td>
        <IndexStatus index={index} />
      </td>
      <td className={table.secondary}>{formatDate(index.created_at)}</td>
      <td className={styles.actions}>
        {confirming ? (
          <div className={styles.confirm} role="group" aria-label={`Delete ${index.name}?`}>
            <span>Delete?</span>
            <button
              type="button"
              className={styles.danger}
              disabled={deleting}
              onClick={onDelete}
              autoFocus
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
            <button type="button" className={styles.link} onClick={onCancelDelete}>
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Delete ${index.name}`}
            title="Delete index"
            onClick={onAskDelete}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  )
}

export function IndexesPanel() {
  const indexes = useIndexes()
  const models = useModels()
  const remove = useDeleteIndex()
  const [creating, setCreating] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const deleteIndex = (index: IndexSetup) =>
    remove.mutate(index.id, { onSuccess: () => setConfirmId(null) })

  return (
    <section className={table.panel} aria-labelledby="indexes-title">
      <header className={table.header}>
        <div>
          <h2 id="indexes-title" className={table.title}>
            Your indexes
          </h2>
          <p className={table.subtitle}>All indexes built from the corpus</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={table.button} onClick={() => void indexes.refetch()}>
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
          <button type="button" className={styles.primary} onClick={() => setCreating(true)}>
            <Plus size={16} aria-hidden="true" />
            New index
          </button>
        </div>
      </header>

      {remove.isError && (
        <p role="alert" className={styles.alert}>
          Couldn't delete the index: {remove.error.message}
        </p>
      )}

      {indexes.isPending ? (
        <EmptyState icon={Layers} message="Loading indexes…" />
      ) : indexes.isError ? (
        <ErrorCard message={indexes.error.message} onRetry={() => void indexes.refetch()} />
      ) : indexes.data.length === 0 ? (
        <EmptyState
          icon={Layers}
          message="No indexes yet. Create one to choose how your corpus is indexed."
        />
      ) : (
        <>
          <div className={table.tableWrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Model</th>
                  <th scope="col">Chunk size</th>
                  <th scope="col">Dimensions</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <span className={styles.srOnly}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {indexes.data.map((index) => (
                  <IndexRow
                    key={index.id}
                    index={index}
                    model={findModel(models.data, index.model_id)}
                    confirming={confirmId === index.id}
                    deleting={remove.isPending && remove.variables === index.id}
                    onAskDelete={() => {
                      remove.reset()
                      setConfirmId(index.id)
                    }}
                    onCancelDelete={() => setConfirmId(null)}
                    onDelete={() => deleteIndex(index)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <NewIndexDialog open={creating} onClose={() => setCreating(false)} />
    </section>
  )
}
