import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AddModelDialog } from './AddModelDialog'
import { addModel, ApiError, searchModels } from '../../api/client'
import { aHubModel, e5Small } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  searchModels: vi.fn(),
  addModel: vi.fn(),
}))

const bge = aHubModel({
  name: 'BAAI/bge-small-en-v1.5',
  display_name: 'bge-small-en-v1.5',
  downloads: 900_000,
  languages: ['en'],
  size_bytes: 0,
  parameters: null,
})

beforeEach(() => {
  vi.mocked(searchModels).mockReset().mockResolvedValue([aHubModel(), bge])
  vi.mocked(addModel).mockReset()
})

function open(onClose = vi.fn()) {
  const user = userEvent.setup()
  renderWithProviders(<AddModelDialog open onClose={onClose} />)
  return { user, onClose }
}

const results = () => screen.findByRole('list', { name: 'Search results' })

describe('AddModelDialog', () => {
  it('renders nothing when closed', () => {
    renderWithProviders(<AddModelDialog open={false} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lists the limits applied to every search', () => {
    open()
    const limits = within(screen.getByRole('list', { name: 'Search limits' })).getAllByRole(
      'listitem',
    )
    expect(limits.map((item) => item.textContent)).toEqual([
      'sentence-transformers models',
      'Embedding tasks: sentence similarity or feature extraction',
      'Licence: Apache 2.0 or MIT',
      'Not gated, no custom code',
      'At most 600M parameters',
    ])
  })

  it('lists the most downloaded suitable models straight away', async () => {
    open()
    const items = within(await results()).getAllByRole('listitem')
    expect(searchModels).toHaveBeenCalledWith('', '')
    expect(items[0]).toHaveTextContent('multilingual-e5-small')
    expect(items[0]).toHaveTextContent('intfloat/multilingual-e5-small')
    const stats = (item: HTMLElement) =>
      Object.fromEntries(
        within(item)
          .getAllByRole('term')
          .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
      )
    expect(stats(items[0])).toEqual({
      Downloads: '1.2M',
      Size: '448.8 MB',
      Parameters: '117.7M',
      Licence: 'MIT',
      Languages: 'English, Dutch, Russian',
    })
    expect(stats(items[1]).Size).toBe('Unknown')
    expect(stats(items[1]).Parameters).toBe('Unknown')
  })

  it('searches by name and language', async () => {
    const { user } = open()
    await results()
    await user.type(screen.getByRole('searchbox', { name: 'Model name or author' }), 'e5')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'nl')
    await vi.waitFor(() => expect(searchModels).toHaveBeenLastCalledWith('e5', 'nl'))
  })

  it('ignores a single character', async () => {
    const { user } = open()
    await results()
    await user.type(screen.getByRole('searchbox', { name: 'Model name or author' }), 'e')
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(searchModels).not.toHaveBeenCalledWith('e', '')
  })

  it('adds a model and says when it downloads', async () => {
    vi.mocked(addModel).mockResolvedValue(e5Small)
    const { user } = open()
    await user.click(
      within(await results()).getByRole('button', { name: 'Add multilingual-e5-small' }),
    )
    expect(addModel).toHaveBeenCalledWith({ name: 'intfloat/multilingual-e5-small' })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Added multilingual-e5-small. It downloads the first time an index that uses it is built.',
    )
  })

  it('shows models that are already added without an Add button', async () => {
    vi.mocked(searchModels).mockResolvedValue([aHubModel({ already_added: true })])
    open()
    const list = await results()
    expect(within(list).getByText('Added')).toBeInTheDocument()
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows why a model was rejected', async () => {
    vi.mocked(addModel).mockRejectedValue(
      new ApiError(422, "Model 'x' can't be used. It runs its own code when loaded."),
    )
    const { user } = open()
    await user.click(within(await results()).getByRole('button', { name: 'Add bge-small-en-v1.5' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('It runs its own code when loaded.')
  })

  it('says when Hugging Face cannot be reached', async () => {
    vi.mocked(searchModels).mockRejectedValue(
      new ApiError(503, "Hugging Face can't be reached. Check your internet connection."),
    )
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent("Hugging Face can't be reached.")
  })

  it('says when nothing matches', async () => {
    vi.mocked(searchModels).mockResolvedValue([])
    open()
    expect(await screen.findByText(/No suitable models match/)).toBeInTheDocument()
  })

  it('closes on Close and Escape', async () => {
    const { user, onClose } = open()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
