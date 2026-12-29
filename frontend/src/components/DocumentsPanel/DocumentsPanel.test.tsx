import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DocumentsPanel } from './DocumentsPanel'
import { ApiError, getDocumentIndexes, getDocuments } from '../../api/client'
import { formatDate } from '../../lib/format'
import { aDocument, aDocumentIndex } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getDocuments: vi.fn(),
  getDocumentIndexes: vi.fn(),
}))

const saga = aDocument({
  id: 'saga',
  name: 'Saga.md',
  path_key: 'd:/work/architecture/saga.md',
  display_path: 'D:\\Work\\Architecture\\Saga.md',
  extension: '.md',
  status: 'stale',
  indexes_total: 2,
  indexes_indexed: 2,
})
const fastApi = aDocument({
  id: 'fastapi',
  name: 'FastAPI.pdf',
  path_key: 'c:/docs/python/fastapi.pdf',
  display_path: 'C:\\Docs\\Python\\FastAPI.pdf',
  status: 'indexed',
  indexes_total: 2,
  indexes_indexed: 1,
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
  vi.mocked(getDocumentIndexes).mockReset().mockResolvedValue([aDocumentIndex()])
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
    expect(await screen.findByText(/No files yet/)).toBeInTheDocument()
  })

  it('offers Add files in the header and in the empty state', async () => {
    vi.mocked(getDocuments).mockResolvedValue([])
    const onAddFiles = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel onAddFiles={onAddFiles} />)
    await screen.findByText(/No files yet/)
    const buttons = screen.getAllByRole('button', { name: 'Add files' })
    expect(buttons).toHaveLength(2)
    await user.click(buttons[0])
    await user.click(buttons[1])
    expect(onAddFiles).toHaveBeenCalledTimes(2)
  })

  it('lists documents from every folder, sorted by name', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    renderWithProviders(<DocumentsPanel />)
    await screen.findByText('Saga.md')
    expect(names()).toEqual(['FastAPI.pdf', 'notes.txt', 'Saga.md'])
  })

  it('shows location, status, size and dates', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga])
    renderWithProviders(<DocumentsPanel />)
    const row = (await screen.findAllByRole('row'))[1]
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('Saga.md')
    expect(cells[0]).toHaveTextContent('D:\\Work\\Architecture')
    expect(cells[1]).toHaveTextContent('Indexed')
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
      'Partly indexed',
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
    expect(await screen.findByText(/No files yet/)).toBeInTheDocument()
  })
})

describe('DocumentsPanel status descriptions', () => {
  it.each([
    [{ indexes_total: 0 }, 'Not indexed', 'There are no indexes yet'],
    [{ indexes_total: 2 }, 'Indexing', 'Waiting to be indexed'],
    [
      { indexes_total: 3, indexes_indexed: 2 },
      'Partly indexed',
      'Indexed in 2 of 3 indexes; the rest are still indexing',
    ],
    [{ indexes_total: 2, indexes_indexed: 2 }, 'Indexed', 'Indexed in all 2 indexes'],
    [
      { indexes_total: 2, indexes_indexed: 1, indexes_failed: 1 },
      'Failed',
      'Indexing failed in 1 of 2 indexes',
    ],
  ])('shows how far a file is indexed: %o as %s', async (counts, label, hint) => {
    vi.mocked(getDocuments).mockResolvedValue([{ ...notes, ...counts }])
    renderWithProviders(<DocumentsPanel />)
    const badge = await screen.findByText(label, { selector: '[data-tone]' })
    expect(badge).toHaveAttribute('title', hint)
  })

  it('shows no disk badge for a file that is fine on disk', async () => {
    vi.mocked(getDocuments).mockResolvedValue([notes])
    renderWithProviders(<DocumentsPanel />)
    await screen.findByText('notes.txt')
    expect(screen.queryByText('Added', { selector: '[data-tone]' })).not.toBeInTheDocument()
    expect(screen.queryByText('Changed', { selector: '[data-tone]' })).not.toBeInTheDocument()
  })

  it('opens a document to show how it stands in each index', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, fastApi])
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)
    expect(
      screen.queryByRole('complementary', { name: 'Document details' }),
    ).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'FastAPI.pdf' }))

    const details = screen.getByRole('complementary', { name: 'Document details' })
    expect(within(details).getByRole('heading', { name: 'FastAPI.pdf' })).toBeInTheDocument()
    expect(await within(details).findByText('MiniLM · 256')).toBeInTheDocument()
    expect(getDocumentIndexes).toHaveBeenCalledWith('fastapi')
    expect(screen.getByRole('button', { name: 'FastAPI.pdf' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('closes the details', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga])
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Saga.md' }))
    await user.click(screen.getByRole('button', { name: 'Close details' }))
    expect(
      screen.queryByRole('complementary', { name: 'Document details' }),
    ).not.toBeInTheDocument()
  })

  it('opens the document it was sent to from Browse', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, fastApi])
    renderWithProviders(<DocumentsPanel highlightId="saga" />)
    const details = await screen.findByRole('complementary', { name: 'Document details' })
    expect(within(details).getByRole('heading', { name: 'Saga.md' })).toBeInTheDocument()
  })

  it('moves the selection away from the document opened from Browse', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, fastApi])
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel highlightId="saga" />)
    expect(await screen.findByRole('row', { current: true })).toHaveTextContent('Saga.md')

    await user.click(screen.getByRole('button', { name: 'FastAPI.pdf' }))
    expect(screen.getByRole('row', { current: true })).toHaveTextContent('FastAPI.pdf')

    await user.click(screen.getByRole('button', { name: 'Close details' }))
    expect(screen.queryByRole('row', { current: true })).not.toBeInTheDocument()
  })
})
