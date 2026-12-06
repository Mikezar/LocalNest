import {
  Boxes,
  ChartColumn,
  Columns2,
  Files,
  HardDrive,
  Info,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import type { MouseEvent } from 'react'

import type { Page } from '../../lib/pages'
import { StatusCard } from '../StatusCard/StatusCard'
import styles from './Sidebar.module.css'

interface NavItem {
  label: string
  icon: LucideIcon
  /** The page it opens; items without one are coming soon. */
  page?: Page
  /** Its place in the lab workflow. */
  step?: number
}

const WORKFLOW: NavItem[] = [
  { label: 'Corpus', icon: Files, page: 'corpus', step: 1 },
  { label: 'Indexes', icon: Layers, page: 'indexes', step: 2 },
  { label: 'Compare', icon: Columns2, step: 3 },
  { label: 'Evaluate', icon: ChartColumn, step: 4 },
]

const SECONDARY: NavItem[] = [
  { label: 'Models', icon: Boxes, page: 'models' },
  { label: 'Settings', icon: Settings },
  { label: 'About', icon: Info },
]

interface NavLinkProps {
  item: NavItem
  current: Page
  collapsed: boolean
  onNavigate?(page: Page): void
}

function NavLink({ item, current, collapsed, onNavigate }: NavLinkProps) {
  const { label, icon: Icon, page, step } = item
  // Collapsed, the label is hidden visually but stays the link's accessible name.
  const content = (
    <>
      <Icon size={20} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
      {step !== undefined && (
        <span className={styles.step} aria-hidden="true">
          {step}
        </span>
      )}
    </>
  )

  if (!page) {
    return (
      <a
        role="link"
        className={styles.link}
        aria-disabled="true"
        title={collapsed ? `${label} (coming soon)` : 'Coming soon'}
      >
        {content}
      </a>
    )
  }

  const open = (event: MouseEvent) => {
    event.preventDefault()
    onNavigate?.(page)
  }
  return (
    <a
      href={`#${page}`}
      className={styles.link}
      aria-current={page === current ? 'page' : undefined}
      title={collapsed ? label : undefined}
      onClick={open}
    >
      {content}
    </a>
  )
}

interface SidebarProps {
  current?: Page
  onNavigate?(page: Page): void
  collapsed?: boolean
  onToggle?(): void
}

export function Sidebar({
  current = 'corpus',
  onNavigate,
  collapsed = false,
  onToggle,
}: SidebarProps) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'

  return (
    <aside className={styles.sidebar} data-collapsed={collapsed ? 'true' : undefined}>
      <div className={styles.brand}>
        <HardDrive size={36} className={styles.logo} aria-hidden="true" />
        <div className={styles.brandText}>
          <div className={styles.name}>LocalNest</div>
          <div className={styles.tagline}>Your local search lab</div>
        </div>
        {onToggle && (
          <button
            type="button"
            className={styles.toggle}
            onClick={onToggle}
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            title={toggleLabel}
          >
            <ToggleIcon size={20} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav className={styles.nav} aria-label="Main">
        {WORKFLOW.map((item) => (
          <NavLink
            key={item.label}
            item={item}
            current={current}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
        <hr className={styles.divider} />
        {SECONDARY.map((item) => (
          <NavLink
            key={item.label}
            item={item}
            current={current}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      <StatusCard compact={collapsed} />
    </aside>
  )
}
