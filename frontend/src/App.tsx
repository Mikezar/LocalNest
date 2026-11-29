import { Sidebar } from './components/Sidebar/Sidebar'
import { useStoredState } from './hooks/useStoredState'
import { LibraryPage } from './pages/LibraryPage'
import styles from './App.module.css'

export const SIDEBAR_COLLAPSED_KEY = 'localnest.sidebarCollapsed'

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

export default function App() {
  const [collapsed, setCollapsed] = useStoredState(SIDEBAR_COLLAPSED_KEY, false, isBoolean)

  return (
    <div className={styles.shell} data-sidebar={collapsed ? 'collapsed' : 'expanded'}>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((current) => !current)} />
      <main className={styles.main}>
        <LibraryPage />
      </main>
    </div>
  )
}
