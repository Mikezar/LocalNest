import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DocumentsPanel } from './DocumentsPanel'
import {
  ApiError,
  deleteDocuments,
  getDocumentIndexes,
  getDocuments,
  getJobs,
  syncCorpus,
} from '../../api/client'
import { formatDate } from '../../lib/format'
import { aDocument, aDocumentIndex, aJob } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getDocuments: vi.fn(),
  getDocumentIndexes: vi.fn(),
  deleteDocuments: vi.fn(),
  getJobs: vi.fn(),
  syncCorpus: vi.fn(),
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
const runbook = aDocument({
  id: 'runbook',
  name: 'Old runbook.txt',
  path_key: 'c:/ops/archive/old runbook.txt',
  display_path: 'C:\\Ops\\Archive\\Old runbook.txt',
  extension: '.txt',
  status: 'missing',
  indexes_total: 2,
  indexes_indexed: 2,
})

beforeEach(() => {
  vi.mocked(getDocuments).mockReset()
  vi.mocked(getDocumentIndexes).mockReset().mockResolvedValue([aDocumentIndex()])
  vi.mocked(deleteDocuments).mockReset()
  vi.mocked(getJobs).mockReset().mockResolvedValue([])
  vi.mocked(syncCorpus).mockReset().mockResolvedValue({ job_id: 'sync-1', status: 'queued' })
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
      'partial',
    )
    expect(names()).toEqual(['FastAPI.pdf'])
  })

  it('groups the filter into indexing and disk states, counting the rows each shows', async () => {
    const user = userEvent.setup()
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi, runbook])
    renderWithProviders(<DocumentsPanel />)
    const filter = await screen.findByRole('combobox', { name: 'Filter by status' })

    expect(
      within(filter)
        .getAllByRole('group')
        .map((g) => g.getAttribute('label')),
    ).toEqual(['Indexing', 'On disk'])
    expect(within(filter).getByRole('option', { name: 'All statuses (4)' })).toBeInTheDocument()
    expect(within(filter).getByRole('option', { name: 'Indexed (2)' })).toBeInTheDocument()
    expect(within(filter).getByRole('option', { name: 'Changed (1)' })).toBeInTheDocument()
    expect(within(filter).getByRole('option', { name: 'Missing (1)' })).toBeInTheDocument()

    await user.selectOptions(filter, 'missing')
    expect(names()).toEqual(['Old runbook.txt'])
    await user.selectOptions(filter, 'stale')
    expect(names()).toEqual(['Saga.md'])

    // Counts follow the search, so they say what each option would show.
    await user.type(screen.getByRole('searchbox', { name: 'Search documents' }), 'ops')
    expect(within(filter).getByRole('option', { name: 'All statuses (1)' })).toBeInTheDocument()
    expect(within(filter).getByRole('option', { name: 'Changed (0)' })).toBeInTheDocument()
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

describe('DocumentsPanel select mode', () => {
  async function openSelectMode() {
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Select' }))
    return user
  }

  function toolbar() {
    return screen.queryByRole('toolbar', { name: 'Selected documents' })
  }

  it('turns checkboxes and the toolbar on, and off again with Done', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    const user = await openSelectMode()

    expect(toolbar()).toHaveTextContent('0 selected')
    expect(screen.getAllByRole('checkbox')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Remove from corpus' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('checkbox', { name: 'Select Saga.md' }))
    expect(toolbar()).toHaveTextContent('1 selected')

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(toolbar()).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(toolbar()).toHaveTextContent('0 selected')
  })

  it('selects only the shown rows with the header checkbox', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    const user = await openSelectMode()
    const search = screen.getByRole('searchbox', { name: 'Search documents' })

    await user.type(search, 'fast')
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown documents' }))
    expect(toolbar()).toHaveTextContent('1 selected')

    await user.clear(search)
    expect(screen.getByRole('checkbox', { name: 'Select FastAPI.pdf' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Select Saga.md' })).not.toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown documents' }))
    expect(toolbar()).toHaveTextContent('3 selected')

    await user.click(screen.getByRole('checkbox', { name: 'Select all shown documents' }))
    expect(toolbar()).toHaveTextContent('0 selected')
  })

  it('closes the details pane and checks rows on click instead of opening them', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, fastApi])
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Saga.md' }))
    expect(screen.getByRole('complementary', { name: 'Document details' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(
      screen.queryByRole('complementary', { name: 'Document details' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByText('Saga.md'))
    expect(screen.getByRole('checkbox', { name: 'Select Saga.md' })).toBeChecked()
    expect(
      screen.queryByRole('complementary', { name: 'Document details' }),
    ).not.toBeInTheDocument()
  })

  it('asks before removing the selected files, naming them', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, fastApi])
    const user = await openSelectMode()
    await user.click(screen.getByRole('checkbox', { name: 'Select Saga.md' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select notes.txt' }))

    await user.click(screen.getByRole('button', { name: 'Remove from corpus' }))

    const dialog = screen.getByRole('alertdialog', { name: 'Remove 2 files from the corpus?' })
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['notes.txt', 'Saga.md'])
    expect(dialog).toHaveTextContent('The files on disk are not touched')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    expect(deleteDocuments).not.toHaveBeenCalled()
  })

  it('removes the selected files when confirmed, then reloads and leaves select mode', async () => {
    vi.mocked(getDocuments).mockResolvedValueOnce([saga, notes, fastApi])
    vi.mocked(getDocuments).mockResolvedValue([fastApi])
    vi.mocked(deleteDocuments).mockResolvedValue(undefined)
    const user = await openSelectMode()
    await user.click(screen.getByRole('checkbox', { name: 'Select Saga.md' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select notes.txt' }))
    await user.click(screen.getByRole('button', { name: 'Remove from corpus' }))

    await user.click(screen.getByRole('button', { name: 'Remove' }))

    expect(deleteDocuments).toHaveBeenCalledWith(expect.arrayContaining(['saga', 'notes']))
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(toolbar()).not.toBeInTheDocument()
    await vi.waitFor(() => expect(names()).toEqual(['FastAPI.pdf']))
    expect(getDocuments).toHaveBeenCalledTimes(2)
  })

  it('counts the files instead of listing them all when many are selected', async () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((letter) =>
      aDocument({ id: letter, name: `${letter}.txt`, display_path: `C:\${letter}.txt` }),
    )
    vi.mocked(getDocuments).mockResolvedValue(many)
    const user = await openSelectMode()
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown documents' }))

    await user.click(screen.getByRole('button', { name: 'Remove from corpus' }))

    const dialog = screen.getByRole('alertdialog', { name: 'Remove 7 files from the corpus?' })
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(5)
    expect(dialog).toHaveTextContent('and 2 more')
  })

  it('keeps the files when cancelled', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes])
    const user = await openSelectMode()
    await user.click(screen.getByRole('checkbox', { name: 'Select Saga.md' }))
    await user.click(screen.getByRole('button', { name: 'Remove from corpus' }))

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(deleteDocuments).not.toHaveBeenCalled()
    expect(toolbar()).toHaveTextContent('1 selected')
  })

  it('shows a failed removal in the dialog', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes])
    vi.mocked(deleteDocuments).mockRejectedValue(new ApiError(500, 'Qdrant is not running'))
    const user = await openSelectMode()
    await user.click(screen.getByRole('checkbox', { name: 'Select Saga.md' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select notes.txt' }))
    await user.click(screen.getByRole('button', { name: 'Remove from corpus' }))

    await user.click(screen.getByRole('button', { name: 'Remove' }))

    const dialog = screen.getByRole('alertdialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't remove the files: Qdrant is not running",
    )
  })

  it('removes the open file from its details pane', async () => {
    vi.mocked(getDocuments).mockResolvedValueOnce([saga, fastApi])
    vi.mocked(getDocuments).mockResolvedValue([saga])
    vi.mocked(deleteDocuments).mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)
    await user.click(await screen.findByRole('button', { name: 'FastAPI.pdf' }))
    const details = screen.getByRole('complementary', { name: 'Document details' })

    await user.click(within(details).getByRole('button', { name: 'Remove from corpus' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Remove FastAPI.pdf from the corpus?' })
    expect(dialog).toHaveTextContent('The file on disk is not touched')
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

    expect(deleteDocuments).toHaveBeenCalledWith(['fastapi'])
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(
      screen.queryByRole('complementary', { name: 'Document details' }),
    ).not.toBeInTheDocument()
    await vi.waitFor(() => expect(names()).toEqual(['Saga.md']))
  })
})

describe('DocumentsPanel sync', () => {
  it('queues a sync of the corpus and refreshes the jobs', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga])
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)

    await user.click(await screen.findByRole('button', { name: 'Sync' }))

    expect(syncCorpus).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(getJobs).toHaveBeenCalledTimes(2))
  })

  it('is busy while a sync job is queued or running', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga])
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ kind: 'sync', status: 'queued', payload: {}, started_at: null, finished_at: null }),
    ])
    renderWithProviders(<DocumentsPanel />)

    const button = await screen.findByRole('button', { name: 'Syncing…' })
    expect(button).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Sync' })).not.toBeInTheDocument()
  })

  it('says when the sync could not be started', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga])
    vi.mocked(syncCorpus).mockRejectedValue(new ApiError(0, 'Backend unreachable'))
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)

    await user.click(await screen.findByRole('button', { name: 'Sync' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't start the sync: Backend unreachable",
    )
    expect(screen.getByRole('button', { name: 'Sync' })).toBeEnabled()
  })

  it('selects all missing files for removal in three clicks', async () => {
    vi.mocked(getDocuments).mockResolvedValue([saga, notes, runbook])
    const user = userEvent.setup()
    renderWithProviders(<DocumentsPanel />)

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Filter by status' }),
      'missing',
    )
    await user.click(screen.getByRole('button', { name: 'Select' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown documents' }))
    await user.click(screen.getByRole('button', { name: 'Remove from corpus' }))

    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Remove Old runbook.txt from the corpus?',
    )
  })
})
