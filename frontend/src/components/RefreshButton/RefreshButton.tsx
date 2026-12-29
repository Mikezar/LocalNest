import { RefreshCw } from 'lucide-react'
import { useState } from 'react'

import table from '../../styles/tablePanel.module.css'
import styles from './RefreshButton.module.css'

/** Long enough to see that the click did something, even when the reload is instant. */
export const MIN_REFRESH_MS = 500

interface RefreshButtonProps {
  onRefresh(): Promise<unknown>
}

/** The panel header's Refresh: spins while it reloads, then shows the fresh data. */
export function RefreshButton({ onRefresh }: RefreshButtonProps) {
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    try {
      await Promise.all([
        onRefresh(),
        new Promise((resolve) => setTimeout(resolve, MIN_REFRESH_MS)),
      ])
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <button
      type="button"
      className={table.button}
      disabled={refreshing}
      onClick={() => void refresh()}
    >
      <RefreshCw size={16} className={refreshing ? styles.spin : undefined} aria-hidden="true" />
      {refreshing ? 'Refreshing…' : 'Refresh'}
    </button>
  )
}
