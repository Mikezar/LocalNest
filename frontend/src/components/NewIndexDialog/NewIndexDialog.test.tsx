import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { NewIndexDialog } from './NewIndexDialog'
import { ApiError, createIndex, getModels } from '../../api/client'
import { anIndex, miniLm } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getModels: vi.fn(),
  createIndex: vi.fn(),
}))

const multilingual = {
  ...miniLm,
  id: '5f0c1d2e-0000-4000-8000-000000000002',
  name: 'intfloat/multilingual-e5-small',
  display_name: 'multilingual-e5-small',
  is_builtin: false,
  max_tokens: 512,
  languages: ['en', 'ru', 'nl'],
}

beforeEach(() => {
  vi.mocked(getModels).mockReset().mockResolvedValue([miniLm, multilingual])
  vi.mocked(createIndex).mockReset()
})

async function openDialog(onClose = vi.fn()) {
  const user = userEvent.setup()
  renderWithProviders(<NewIndexDialog open onClose={onClose} />)
  await screen.findByRole('combobox', { name: 'Embedding model' })
  return { user, onClose }
}

const chunkSelect = () => screen.getByRole('combobox', { name: 'Chunk size (tokens)' })
const nameInput = () => screen.getByRole('textbox', { name: 'Name' })
const createButton = () => screen.getByRole('button', { name: 'Create index' })

describe('NewIndexDialog', () => {
  it('renders nothing when closed', () => {
    renderWithProviders(<NewIndexDialog open={false} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('starts with the first model, its largest chunk size and a suggested name', async () => {
    await openDialog()
    expect(screen.getByRole('combobox', { name: 'Embedding model' })).toHaveValue(miniLm.id)
    expect(chunkSelect()).toHaveValue('256')
    expect(nameInput()).toHaveValue('all-MiniLM-L6-v2 · 256')
    expect(screen.getByText('English · 384 dimensions')).toBeInTheDocument()
  })

  it('updates the suggestion with the model and chunk size until the name is edited', async () => {
    const { user } = await openDialog()
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Embedding model' }),
      multilingual.id,
    )
    expect(chunkSelect()).toHaveValue('512')
    expect(nameInput()).toHaveValue('multilingual-e5-small · 512')
    expect(screen.getByText('English, Russian, Dutch · 384 dimensions')).toBeInTheDocument()

    await user.selectOptions(chunkSelect(), '128')
    expect(nameInput()).toHaveValue('multilingual-e5-small · 128')

    await user.clear(nameInput())
    await user.type(nameInput(), 'My index')
    await user.selectOptions(chunkSelect(), '64')
    expect(nameInput()).toHaveValue('My index')
  })

  it('sends the form and closes when the index is created', async () => {
    vi.mocked(createIndex).mockResolvedValue(anIndex({ name: 'Small', chunk_max_tokens: 128 }))
    const { user, onClose } = await openDialog()
    await user.selectOptions(chunkSelect(), '128')
    await user.clear(nameInput())
    await user.type(nameInput(), '  Small  ')
    await user.click(createButton())

    expect(createIndex).toHaveBeenCalledWith({
      name: 'Small',
      model_id: miniLm.id,
      chunk_max_tokens: 128,
    })
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('illustrates the processing with the chosen chunk size and model', async () => {
    const { user } = await openDialog()
    const steps = screen.getByRole('list', { name: 'How this index processes a document' })
    expect(steps).toHaveTextContent('up to 256 tokens each')
    expect(steps).toHaveTextContent('384 numbers per chunk, by all-MiniLM-L6-v2')

    await user.selectOptions(chunkSelect(), '128')
    expect(steps).toHaveTextContent('up to 128 tokens each')
  })

  it('offers only the chunk sizes the model can take', async () => {
    await openDialog()
    const sizes = within(chunkSelect())
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(sizes).toEqual(['64', '128', '256'])
  })

  it('blocks Create without a name', async () => {
    const { user } = await openDialog()
    await user.clear(nameInput())
    expect(createButton()).toBeDisabled()
  })

  it('shows why the backend rejected the index and stays open', async () => {
    vi.mocked(createIndex).mockRejectedValue(new ApiError(409, 'An index with this name exists.'))
    const { user, onClose } = await openDialog()
    await user.click(createButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('An index with this name exists.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on Cancel and Escape without creating', async () => {
    const { user, onClose } = await openDialog()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(createIndex).not.toHaveBeenCalled()
  })

  it('reports models that fail to load', async () => {
    vi.mocked(getModels).mockRejectedValue(new ApiError(0, 'Backend unreachable'))
    renderWithProviders(<NewIndexDialog open onClose={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Backend unreachable')
    expect(createButton()).toBeDisabled()
  })
})
