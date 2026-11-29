import {
  FlaskConical,
  Folder,
  HardDrive,
  Info,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  type LucideIcon,
} from 'lucide-react'

import { StatusCard } from '../StatusCard/StatusCard'
import styles from './Sidebar.module.css'

interface NavItem {
  label: string
  icon: LucideIcon
  active?: boolean
}

const PRIMARY: NavItem[] = [
  { label: 'Storage', icon: Folder, active: true },
  { label: 'Search', icon: Search },
  { label: 'Lab', icon: FlaskConical },
]

const SECONDARY: NavItem[] = [
  { label: 'Settings', icon: Settings },
  { label: 'About', icon: Info },
]

function NavLink({ label, icon: Icon, active, collapsed }: NavItem & { collapsed: boolean }) {
  // Collapsed, the label is hidden visually but stays the link's accessible name.
  const content = (
    <>
      <Icon size={20} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
    </>
  )
  if (active) {
    return (
      <a href="#" className={styles.link} aria-current="page" title={collapsed ? label : undefined}>
        {content}
      </a>
    )
  }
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

interface SidebarProps {
  collapsed?: boolean
  onToggle?(): void
}

export function Sidebar({ collapsed = false, onToggle }: SidebarProps) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'

  return (
    <aside className={styles.sidebar} data-collapsed={collapsed ? 'true' : undefined}>
      <div className={styles.brand}>
        <HardDrive size={36} className={styles.logo} aria-hidden="true" />
        <div className={styles.brandText}>
          <div className={styles.name}>LocalNest</div>
          <div className={styles.tagline}>Your local knowledge hub</div>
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
        {PRIMARY.map((item) => (
          <NavLink key={item.label} {...item} collapsed={collapsed} />
        ))}
        <hr className={styles.divider} />
        {SECONDARY.map((item) => (
          <NavLink key={item.label} {...item} collapsed={collapsed} />
        ))}
      </nav>

      <StatusCard compact={collapsed} />
    </aside>
  )
}
