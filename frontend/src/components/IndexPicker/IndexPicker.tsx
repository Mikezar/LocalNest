import type { DocumentIndexStatus } from '../../api/types'
import { sortIndexesByName } from '../../lib/indexes'
import styles from './IndexPicker.module.css'

interface IndexPickerProps {
  /** The indexes to offer; shown sorted by name. */
  indexes: DocumentIndexStatus[]
  value: string | null
  onChange(indexId: string): void
}

/** Chooses which index's view of a document to show, e.g. its chunks or its preview. */
export function IndexPicker({ indexes, value, onChange }: IndexPickerProps) {
  return (
    <label className={styles.picker}>
      Index
      <select value={value ?? ''} onChange={(event) => onChange(event.target.value)}>
        {sortIndexesByName(indexes).map((option) => (
          <option key={option.index_id} value={option.index_id}>
            {option.index_name}
          </option>
        ))}
      </select>
    </label>
  )
}
