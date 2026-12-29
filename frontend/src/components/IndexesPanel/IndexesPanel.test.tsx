import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { IndexesPanel } from './IndexesPanel'
import { ApiError, deleteIndex, getIndexes, getModels } from '../../api/client'
import { anIndex, miniLm } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getIndexes: vi.fn(),
  getModels: vi.fn(),
  deleteIndex: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(getIndexes).mockReset().mockResolvedValue([anIndex()])
  vi.mocked(getModels).mockReset().mockResolvedValue([miniLm])
  vi.mocked(deleteIndex).mockReset()
})

const rows = () => screen.getAllByRole('row').slice(1)

describe('IndexesPanel', () => {
  it('lists each index with its model, chunk size, dimensions and status', async () => {
    renderWithProviders(<IndexesPanel />)
    await screen.findByText('MiniLM · 256')
    const cells = within(rows()[0]).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('MiniLM · 256')
    expect(cells[1]).toHaveTextContent('all-MiniLM-L6-v2')
    expect(cells[1]).toHaveTextContent('English')
    expect(cells[2]).toHaveTextContent('256 tokens')
    expect(cells[3]).toHaveTextContent('384')
    expect(cells[4]).toHaveTextContent('Built')
  })

  it.each([
    [{ documents_total: 0, documents_indexed: 0, documents_failed: 0 }, 'No documents'],
    [{ documents_total: 214, documents_indexed: 118, documents_failed: 2 }, 'Indexing 120 of 214'],
    [{ documents_total: 5, documents_indexed: 3, documents_failed: 2 }, 'Built · 2 failed'],
    [{ documents_total: 5, documents_indexed: 5, documents_failed: 0 }, 'Built'],
  ])('shows the build progress %o as "%s"', async (counts, label) => {
    vi.mocked(getIndexes).mockResolvedValue([anIndex(counts)])
    renderWithProviders(<IndexesPanel />)
    await screen.findByText('MiniLM · 256')
    expect(within(rows()[0]).getAllByRole('cell')[4]).toHaveTextContent(label)
  })

  it('shows the raw model id when the catalog no longer lists it', async () => {
    vi.mocked(getIndexes).mockResolvedValue([
      anIndex({ model_id: 'gone', embedding_model: 'old/model' }),
    ])
    renderWithProviders(<IndexesPanel />)
    expect(await screen.findByText('old/model')).toBeInTheDocument()
  })

  it('explains what to do when there are no indexes', async () => {
    vi.mocked(getIndexes).mockResolvedValue([])
    renderWithProviders(<IndexesPanel />)
    expect(await screen.findByText(/No indexes yet/)).toBeInTheDocument()
  })

  it('shows a load error with a retry', async () => {
    vi.mocked(getIndexes).mockRejectedValue(new ApiError(0, 'Backend unreachable'))
    const user = userEvent.setup()
    renderWithProviders(<IndexesPanel />)
    expect(await screen.findByText('Backend unreachable')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(getIndexes).toHaveBeenCalledTimes(2)
  })

  it('opens the New index dialog', async () => {
    const user = userEvent.setup()
    renderWithProviders(<IndexesPanel />)
    await user.click(screen.getByRole('button', { name: 'New index' }))
    expect(screen.getByRole('dialog', { name: 'New index' })).toBeInTheDocument()
  })

  it('deletes an index only after confirming, then reloads the list', async () => {
    vi.mocked(deleteIndex).mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<IndexesPanel />)

    await user.click(await screen.findByRole('button', { name: 'Delete MiniLM · 256' }))
    expect(deleteIndex).not.toHaveBeenCalled()
    const confirm = screen.getByRole('group', { name: 'Delete MiniLM · 256?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))

    expect(deleteIndex).toHaveBeenCalledWith('index-1')
    await vi.waitFor(() => expect(getIndexes).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('group', { name: 'Delete MiniLM · 256?' })).not.toBeInTheDocument()
  })

  it('keeps the index when the delete is cancelled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<IndexesPanel />)
    await user.click(await screen.findByRole('button', { name: 'Delete MiniLM · 256' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(deleteIndex).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete MiniLM · 256' })).toBeInTheDocument()
  })

  it('reports a failed delete', async () => {
    vi.mocked(deleteIndex).mockRejectedValue(new ApiError(404, 'Index not found'))
    const user = userEvent.setup()
    renderWithProviders(<IndexesPanel />)
    await user.click(await screen.findByRole('button', { name: 'Delete MiniLM · 256' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't delete the index: Index not found",
    )
  })
})
