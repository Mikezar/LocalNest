import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DocumentsPanel } from './DocumentsPanel'
import { ApiError, getDocuments } from '../../api/client'
import { formatDate } from '../../lib/format'
import { aDocument } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getDocuments: vi.fn(),
}))

const saga = aDocument({
  id: 'saga',
  name: 'Saga.md',
  path_key: 'd:/work/architecture/saga.md',
  display_path: 'D:\\Work\\Architecture\\Saga.md',
  extension: '.md',
  status: 'stale',
})
const fastApi = aDocument({
  id: 'fastapi',
  name: 'FastAPI.pdf',
  path_key: 'c:/docs/python/fastapi.pdf',
  display_path: 'C:\\Docs\\Python\\FastAPI.pdf',
  status: 'indexed',
})
const notes = aDocument({
  id: 'notes',
  name: 'notes.txt',
  path_key: 'c:/personal/notes.txt',
  display_path: 'C:\\Personal\\notes.txt',
  extension: '.txt',
  status: 'new',
})

beforeEach(() => {
  vi.mocked(getDocuments).mockReset()
})

function names() {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].querySelector('[class~="name"]')?.textContent)
}

describe('DocumentsPanel', () => {
  it('explains how to add files when none are added', async () => {
    vi.mocked(getDocuments).mockResolvedValue([])
    renderWithProviders(<DocumentsPanel />)
    expect(await screen.findByText(/No files added yet/)).toBeInTheDocument()
  })

  it('lists documents from every folder, sorted by name', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    renderWithProviders(<DocumentsPanel />)
    await screen.findByText('3 documents')
    expect(names()).toEqual(['FastAPI.pdf', 'notes.txt', 'Saga.md'])
  })

  it('shows location, status, size and dates', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga])
    renderWithProviders(<DocumentsPanel />)
    const row = (await screen.findAllByRole('row'))[1]
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('Saga.md')
    expect(cells[0]).toHaveTextContent('D:\\Work\\Architecture')
    expect(cells[1]).toHaveTextContent('Changed')
    expect(cells[2]).toHaveTextContent('2.3 MB')
    expect(cells[3]).toHaveTextContent(formatDate(saga.modified_at_disk))
    expect(cells[4]).toHaveTextContent(formatDate(saga.created_at))
  })

  it('searches names and locations', async () => {
    const user = userEvent.setup()
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    renderWithProviders(<DocumentsPanel />)
    const search = await screen.findByRole('searchbox', { name: 'Search documents' })

    await user.type(search, 'personal')
    expect(names()).toEqual(['notes.txt'])
    expect(screen.getByText('1 of 3 documents')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'fast')
    expect(names()).toEqual(['FastAPI.pdf'])
  })

  it('filters by status', async () => {
    const user = userEvent.setup()
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    renderWithProviders(<DocumentsPanel />)
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Filter by status' }),
      'Indexed',
    )
    expect(names()).toEqual(['FastAPI.pdf'])
  })

  it('says when nothing matches', async () => {
    const user = userEvent.setup()
    vi.mocked(getDocuments).mockResolvedValue([saga])
    renderWithProviders(<DocumentsPanel />)
    await user.type(await screen.findByRole('searchbox'), 'zzz')
    expect(screen.getByText('No documents match these filters.')).toBeInTheDocument()
  })

  it('shows an error and retries', async () => {
    const user = userEvent.setup()
    vi.mocked(getDocuments).mockRejectedValueOnce(new ApiError(0, 'Backend unreachable'))
    vi.mocked(getDocuments).mockResolvedValue([])
    renderWithProviders(<DocumentsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/No files added yet/)).toBeInTheDocument()
  })
})

describe('DocumentsPanel status descriptions', () => {
  it('explains that Added means the file details are saved for later indexing and sync', async () => {
    vi.mocked(getDocuments).mockResolvedValue([notes])
    renderWithProviders(<DocumentsPanel />)
    const badge = await screen.findByText('Added', { selector: '[data-tone]' })
    expect(badge).toHaveAttribute('title', 'File details are saved for later indexing and sync')
  })
})
