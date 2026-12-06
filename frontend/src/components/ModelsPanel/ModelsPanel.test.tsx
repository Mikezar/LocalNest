import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ModelsPanel } from './ModelsPanel'
import { ApiError, deleteModel, getModels, searchModels } from '../../api/client'
import { e5Small, miniLm } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getModels: vi.fn(),
  deleteModel: vi.fn(),
  searchModels: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(getModels).mockReset().mockResolvedValue([miniLm, e5Small])
  vi.mocked(deleteModel).mockReset()
  vi.mocked(searchModels).mockReset().mockResolvedValue([])
})

const rowFor = async (name: string) => (await screen.findByText(name)).closest('tr')!

describe('ModelsPanel', () => {
  it('lists each model with its facts', async () => {
    renderWithProviders(<ModelsPanel />)
    const cells = within(await rowFor('multilingual-e5-small')).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('intfloat/multilingual-e5-small · revision 614241f')
    expect(cells[1]).toHaveTextContent('English, Dutch, Russian')
    expect(cells[2]).toHaveTextContent('384')
    expect(cells[3]).toHaveTextContent('512')
    expect(cells[4]).toHaveTextContent('MB')
    expect(cells[5]).toHaveTextContent('MIT')
    expect(cells[6]).toHaveTextContent('Not used')
  })

  it('marks the built-in model and never lets it be removed', async () => {
    renderWithProviders(<ModelsPanel />)
    const row = await rowFor('all-MiniLM-L6-v2')
    expect(within(row).getByText('Built-in')).toBeInTheDocument()
    const remove = within(row).getByRole('button', { name: 'Remove all-MiniLM-L6-v2' })
    expect(remove).toBeDisabled()
    expect(remove).toHaveAttribute('title', 'Built-in models can’t be removed')
  })

  it('blocks removing a model that indexes use', async () => {
    vi.mocked(getModels).mockResolvedValue([miniLm, { ...e5Small, index_count: 2 }])
    renderWithProviders(<ModelsPanel />)
    const row = await rowFor('multilingual-e5-small')
    expect(row).toHaveTextContent('2 indexes')
    expect(within(row).getByRole('button', { name: /^Remove/ })).toBeDisabled()
  })

  it('asks in a dialog before removing, without changing the table', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ModelsPanel />)
    const row = await rowFor('multilingual-e5-small')
    const before = row.innerHTML

    await user.click(within(row).getByRole('button', { name: 'Remove multilingual-e5-small' }))

    const dialog = screen.getByRole('alertdialog', { name: 'Remove model?' })
    expect(dialog).toHaveTextContent('multilingual-e5-small will no longer be offered')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    expect(row.innerHTML).toBe(before)
    expect(deleteModel).not.toHaveBeenCalled()
  })

  it('removes the model when confirmed, then closes and reloads', async () => {
    vi.mocked(deleteModel).mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<ModelsPanel />)

    await user.click(await screen.findByRole('button', { name: 'Remove multilingual-e5-small' }))
    await user.click(screen.getByRole('button', { name: 'Remove model' }))

    expect(deleteModel).toHaveBeenCalledWith(e5Small.id)
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(getModels).toHaveBeenCalledTimes(2)
  })

  it('keeps the model when cancelled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ModelsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Remove multilingual-e5-small' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(deleteModel).not.toHaveBeenCalled()
  })

  it('shows a failed removal in the dialog', async () => {
    vi.mocked(deleteModel).mockRejectedValue(new ApiError(409, 'Model is used by 1 index.'))
    const user = userEvent.setup()
    renderWithProviders(<ModelsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Remove multilingual-e5-small' }))
    await user.click(screen.getByRole('button', { name: 'Remove model' }))
    const dialog = screen.getByRole('alertdialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't remove the model: Model is used by 1 index.",
    )
  })

  it('opens the Add model dialog', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ModelsPanel />)
    await user.click(screen.getByRole('button', { name: 'Add model' }))
    expect(screen.getByRole('dialog', { name: 'Add model' })).toBeInTheDocument()
  })

  it('shows a load error with a retry', async () => {
    vi.mocked(getModels).mockRejectedValue(new ApiError(0, 'Backend unreachable'))
    const user = userEvent.setup()
    renderWithProviders(<ModelsPanel />)
    expect(await screen.findByText('Backend unreachable')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(getModels).toHaveBeenCalledTimes(2)
  })
})
