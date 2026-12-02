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
  it('lists the lab workflow in order and marks the current page', () => {
    renderWithProviders(<Sidebar current="indexes" />)
    const names = screen.getAllByRole('link').map((link) => link.textContent)
    expect(names.slice(0, 4)).toEqual(['Corpus1', 'Indexes2', 'Compare3', 'Evaluate4'])
    expect(screen.getByRole('link', { name: 'Indexes' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Corpus' })).not.toHaveAttribute('aria-current')
  })

  it('opens a page without following the link', async () => {
    const user = userEvent.setup()
    const onNavigate = vi.fn()
    renderWithProviders(<Sidebar onNavigate={onNavigate} />)
    await user.click(screen.getByRole('link', { name: 'Indexes' }))
    expect(onNavigate).toHaveBeenCalledWith('indexes')
    expect(window.location.hash).toBe('')
  })

  it.each(['Compare', 'Evaluate', 'Settings', 'About'])('shows %s as coming soon', (label) => {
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
    expect(screen.getByRole('link', { name: 'Corpus' })).toHaveAttribute('title', 'Corpus')
    expect(screen.getByRole('link', { name: 'Compare' })).toHaveAttribute(
      'title',
      'Compare (coming soon)',
    )
  })

  it('has no toggle when nothing handles it', () => {
    renderWithProviders(<Sidebar />)
    expect(screen.queryByRole('button', { name: /sidebar/ })).not.toBeInTheDocument()
  })
})
