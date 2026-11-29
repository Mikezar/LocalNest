import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Sidebar } from './Sidebar'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getHealth: vi.fn(() => new Promise(() => {})),
}))

describe('Sidebar', () => {
  it('marks Storage as the current page', () => {
    renderWithProviders(<Sidebar />)
    expect(screen.getByRole('link', { name: 'Storage' })).toHaveAttribute('aria-current', 'page')
  })

  it.each(['Search', 'Lab', 'Settings', 'About'])('shows %s as coming soon', (label) => {
    renderWithProviders(<Sidebar />)
    const item = screen.getByRole('link', { name: label })
    expect(item).toHaveAttribute('aria-disabled', 'true')
    expect(item).toHaveAttribute('title', 'Coming soon')
  })
})

describe('Sidebar collapsing', () => {
  it('collapses with the toggle', async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn()
    renderWithProviders(<Sidebar onToggle={onToggle} />)
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(onToggle).toHaveBeenCalled()
  })

  it('keeps the navigation usable as an icon rail', () => {
    renderWithProviders(<Sidebar collapsed onToggle={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.getByRole('link', { name: 'Storage' })).toHaveAttribute('title', 'Storage')
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute(
      'title',
      'Search (coming soon)',
    )
  })

  it('has no toggle when nothing handles it', () => {
    renderWithProviders(<Sidebar />)
    expect(screen.queryByRole('button', { name: /sidebar/ })).not.toBeInTheDocument()
  })
})
