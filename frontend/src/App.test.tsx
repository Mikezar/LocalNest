import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App, { SIDEBAR_COLLAPSED_KEY } from './App'
import { getDocuments, getHealth, getIndexes, getJobs, getModels } from './api/client'
import { PAGE_KEY } from './lib/pages'
import { aJob, miniLm } from './test/fixtures'
import { renderWithProviders } from './test/utils'

vi.mock('./api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api/client')>()),
  getHealth: vi.fn(),
  getJobs: vi.fn(),
  getDocuments: vi.fn(),
  getIndexes: vi.fn(),
  getModels: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(getHealth)
    .mockReset()
    .mockReturnValue(new Promise(() => {}))
  vi.mocked(getJobs).mockReset().mockResolvedValue([])
  vi.mocked(getDocuments).mockReset().mockResolvedValue([])
  vi.mocked(getIndexes).mockReset().mockResolvedValue([])
  vi.mocked(getModels).mockReset().mockResolvedValue([miniLm])
})

describe('App', () => {
  it('opens on the Corpus page', () => {
    renderWithProviders(<App />)
    expect(screen.getByRole('heading', { name: 'Corpus', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Browse files' })).toBeInTheDocument()
  })

  it('switches pages from the sidebar and remembers the page', async () => {
    const user = userEvent.setup()
    const first = renderWithProviders(<App />)
    await user.click(screen.getByRole('link', { name: 'Indexes' }))
    expect(screen.getByRole('heading', { name: 'Indexes', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your indexes' })).toBeInTheDocument()
    expect(localStorage.getItem(PAGE_KEY)).toBe('"indexes"')
    first.unmount()

    renderWithProviders(<App />)
    expect(screen.getByRole('heading', { name: 'Indexes', level: 1 })).toBeInTheDocument()
  })

  it('opens the Models page from the sidebar', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />)
    await user.click(screen.getByRole('link', { name: 'Models' }))
    expect(screen.getByRole('heading', { name: 'Models', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('all-MiniLM-L6-v2')).toBeInTheDocument()
  })

  it('shows running jobs in the top bar and opens the list', async () => {
    vi.mocked(getJobs).mockResolvedValue([aJob({ status: 'running', finished_at: null })])
    const user = userEvent.setup()
    renderWithProviders(<App />)

    await user.click(await screen.findByRole('button', { name: '1 job running' }))
    const drawer = screen.getByRole('dialog', { name: 'Jobs' })
    expect(within(drawer).getByRole('heading', { name: 'Jobs' })).toBeInTheDocument()

    await user.click(within(drawer).getByRole('button', { name: 'Close jobs' }))
    expect(screen.queryByRole('dialog', { name: 'Jobs' })).not.toBeInTheDocument()
  })
})

describe('App sidebar', () => {
  it('remembers that the sidebar was collapsed', async () => {
    const user = userEvent.setup()
    const first = renderWithProviders(<App />)
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('true')
    first.unmount()

    renderWithProviders(<App />)
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
  })
})
