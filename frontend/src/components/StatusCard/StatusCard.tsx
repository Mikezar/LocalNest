import { useHealth } from '../../hooks/useHealth'
import styles from './StatusCard.module.css'

/** `compact`: just the status dot, for the collapsed sidebar; the text stays for screen readers. */
export function StatusCard({ compact = false }: { compact?: boolean }) {
  const health = useHealth()

  const state = health.isSuccess ? 'connected' : health.isError ? 'unreachable' : 'checking'
  const label = {
    connected: 'Backend: connected',
    unreachable: 'Backend: unreachable',
    checking: 'Backend: checking…',
  }[state]

  if (compact) {
    return (
      <div className={styles.compact} role="status" title={label}>
        <span className={styles.dot} data-state={state} aria-hidden="true" />
        <span className={styles.srOnly}>{label}</span>
      </div>
    )
  }

  return (
    <div className={styles.card} role="status">
      <div className={styles.title}>
        <span className={styles.dot} data-state={state} aria-hidden="true" />
        Local workspace
      </div>
      <div className={styles.backend}>{label}</div>
      {health.data && <div className={styles.version}>v{health.data.version}</div>}
    </div>
  )
}
