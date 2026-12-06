import { Boxes, Files, Layers, type LucideIcon } from 'lucide-react'
import { useState } from 'react'

import { IndexesPanel } from './components/IndexesPanel/IndexesPanel'
import { JobsButton, JobsDrawer } from './components/JobsDrawer/JobsDrawer'
import { ModelsPanel } from './components/ModelsPanel/ModelsPanel'
import { Sidebar } from './components/Sidebar/Sidebar'
import { useStoredState } from './hooks/useStoredState'
import { isPage, PAGE_KEY, PAGE_TITLES, type Page } from './lib/pages'
import { CorpusPage } from './pages/CorpusPage'
import styles from './App.module.css'

export const SIDEBAR_COLLAPSED_KEY = 'localnest.sidebarCollapsed'

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

const PAGE_ICONS: Record<Page, LucideIcon> = { corpus: Files, indexes: Layers, models: Boxes }

export default function App() {
  const [collapsed, setCollapsed] = useStoredState(SIDEBAR_COLLAPSED_KEY, false, isBoolean)
  const [page, setPage] = useStoredState<Page>(PAGE_KEY, 'corpus', isPage)
  const [jobsOpen, setJobsOpen] = useState(false)
  const Icon = PAGE_ICONS[page]

  return (
    <div className={styles.shell} data-sidebar={collapsed ? 'collapsed' : 'expanded'}>
      <Sidebar
        current={page}
        onNavigate={setPage}
        collapsed={collapsed}
        onToggle={() => setCollapsed((current) => !current)}
      />
      <main className={styles.main}>
        <header className={styles.topbar}>
          <h1 className={styles.title}>
            <Icon size={26} aria-hidden="true" />
            {PAGE_TITLES[page]}
          </h1>
          <JobsButton onOpen={() => setJobsOpen(true)} />
        </header>
        {/* Corpus stays mounted, so the tree, selection and search survive page switches. */}
        <div className={styles.page} hidden={page !== 'corpus'}>
          <CorpusPage onViewJobs={() => setJobsOpen(true)} />
        </div>
        {page === 'indexes' && (
          <div className={styles.page}>
            <IndexesPanel />
          </div>
        )}
        {page === 'models' && (
          <div className={styles.page}>
            <ModelsPanel />
          </div>
        )}
      </main>
      <JobsDrawer open={jobsOpen} onClose={() => setJobsOpen(false)} />
    </div>
  )
}
