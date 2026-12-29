import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CorpusPage, SCANNED_KEY } from './CorpusPage'
import {
  addToIndex,
  ApiError,
  getDocuments,
  getDrives,
  getJobs,
  listDirectory,
  scanDirectory,
} from '../api/client'
import { aDocument, aJob, scanResult } from '../test/fixtures'
import { renderWithProviders } from '../test/utils'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  scanDirectory: vi.fn(),
  listDirectory: vi.fn(),
  getDrives: vi.fn(),
  getJobs: vi.fn(),
  getDocuments: vi.fn(),
  addToIndex: vi.fn(),
}))

const onViewJobs = vi.fn()

beforeEach(() => {
  onViewJobs.mockReset()
  vi.mocked(scanDirectory).mockReset()
  vi.mocked(listDirectory).mockReset()
  vi.mocked(addToIndex).mockReset()
  vi.mocked(getJobs).mockReset().mockResolvedValue([])
  vi.mocked(getDocuments).mockReset().mockResolvedValue([])
})

const renderPage = () => renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)

/** The Add files panel, which covers the corpus list while it is open. */
const panel = () => within(screen.getByRole('dialog', { name: 'Add files' }))

/** Renders the page and opens Add files from the corpus list's header. */
async function openAddFiles() {
  const user = userEvent.setup()
  renderPage()
  const [headerButton] = await screen.findAllByRole('button', { name: 'Add files' })
  await user.click(headerButton)
  return user
}

async function scan(user: ReturnType<typeof userEvent.setup>, path: string) {
  await user.type(panel().getByRole('textbox', { name: 'Source directory' }), path)
  await user.click(panel().getByRole('button', { name: 'Scan' }))
}

describe('CorpusPage corpus files', () => {
  it('lists the files in the corpus', async () => {
    vi.mocked(getDocuments).mockResolvedValue([aDocument({ name: 'FastAPI.pdf' })])
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Corpus files' })).toBeInTheDocument()
    expect(await screen.findByText('FastAPI.pdf')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('offers to add files when the corpus is empty', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/No files yet/)).toBeInTheDocument()
    const buttons = screen.getAllByRole('button', { name: 'Add files' })
    await user.click(buttons[buttons.length - 1])
    expect(screen.getByRole('dialog', { name: 'Add files' })).toBeInTheDocument()
  })

  it('opens Add files and closes it again', async () => {
    const user = await openAddFiles()
    expect(panel().getByText('Choose a source directory and press Scan')).toBeInTheDocument()

    await user.click(panel().getByRole('button', { name: 'Close Add files' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const [headerButton] = screen.getAllByRole('button', { name: 'Add files' })
    await user.click(headerButton)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not scan the disk until Add files is opened', async () => {
    localStorage.setItem(SCANNED_KEY, '"C:/Docs/Knowledge"')
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderPage()
    await screen.findByText(/No files yet/)
    expect(scanDirectory).not.toHaveBeenCalled()
  })
})

describe('CorpusPage scanning in Add files', () => {
  it('asks for a source directory before the first scan', async () => {
    await openAddFiles()
    expect(panel().getByText('Choose a source directory and press Scan')).toBeInTheDocument()
    expect(panel().getByRole('button', { name: 'Scan' })).toBeDisabled()
  })

  it('scans the typed path and shows the totals', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    expect(scanDirectory).toHaveBeenCalledWith('C:/Docs/Knowledge')
    expect(await screen.findByTestId('scan-summary')).toHaveTextContent('3 documents · 3 folders')
  })

  it('disables Scan while a scan is running', async () => {
    vi.mocked(scanDirectory).mockReturnValue(new Promise(() => {}))
    const user = await openAddFiles()
    await scan(user, 'C:/Docs')
    expect(panel().getByRole('button', { name: 'Scan' })).toBeDisabled()
  })

  it('shows the API error and retries', async () => {
    vi.mocked(scanDirectory).mockRejectedValue(new ApiError(404, 'Directory not found'))
    const user = await openAddFiles()
    await scan(user, 'C:/nope')
    expect(await panel().findByText('Directory not found')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Retry' }))
    expect(scanDirectory).toHaveBeenCalledTimes(2)
  })

  it('shows an unreachable backend instead of a blank panel', async () => {
    vi.mocked(scanDirectory).mockRejectedValue(new ApiError(0, 'Backend unreachable'))
    const user = await openAddFiles()
    await scan(user, 'C:/Docs')
    expect(await panel().findByText('Backend unreachable')).toBeInTheDocument()
  })

  it('remembers scanned folders in the recent list', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await screen.findByTestId('scan-summary')
    await user.click(panel().getByRole('button', { name: 'Recent folders' }))
    expect(panel().getByRole('button', { name: 'C:/Docs/Knowledge' })).toBeInTheDocument()
  })

  it('refreshes the last scan', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    expect(await screen.findByTestId('scan-summary')).toHaveTextContent('3 documents')
    await user.click(panel().getByRole('button', { name: 'Refresh' }))
    expect(scanDirectory).toHaveBeenCalledTimes(2)
  })

  it('re-scans a folder that was scanned before', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/A')
    await screen.findByTestId('scan-summary')
    const input = panel().getByRole('textbox', { name: 'Source directory' })
    await user.clear(input)
    await user.type(input, 'C:/B')
    await user.click(panel().getByRole('button', { name: 'Scan' }))
    await user.clear(input)
    await user.type(input, 'C:/A')
    await user.click(panel().getByRole('button', { name: 'Scan' }))
    await vi.waitFor(() => expect(scanDirectory).toHaveBeenCalledTimes(3))
  })

  it('fills the source directory from the folder picker without scanning', async () => {
    vi.mocked(getDrives).mockResolvedValue([
      { name: 'C:/', path: 'C:/', kind: 'drive', modified_at: '' },
    ])
    vi.mocked(listDirectory).mockResolvedValue([])
    const user = await openAddFiles()
    await user.click(panel().getByRole('button', { name: 'Browse folders' }))
    await user.click(await screen.findByRole('button', { name: 'C:/' }))
    await screen.findByText('No subfolders')
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(panel().getByRole('textbox', { name: 'Source directory' })).toHaveValue('C:/')
    expect(scanDirectory).not.toHaveBeenCalled()
  })
})

describe('CorpusPage selection in Add files', () => {
  async function scannedAndSelected(name: RegExp) {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name }))
    return user
  }

  it('shows details for the clicked file', async () => {
    await scannedAndSelected(/^notes\.txt/)
    expect(panel().getByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    expect(panel().getByText('Text Document')).toBeInTheDocument()
  })

  it('drops a selection that no longer exists after Refresh', async () => {
    vi.mocked(scanDirectory).mockResolvedValueOnce(scanResult)
    vi.mocked(scanDirectory).mockResolvedValueOnce(scanResult.filter((n) => n.name !== 'notes.txt'))
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    await user.click(panel().getByRole('button', { name: 'Refresh' }))
    expect(await panel().findByText('Select a file or folder to see details')).toBeInTheDocument()
  })

  it('shows refreshed data for the selected node', async () => {
    const [arch, empty, notes] = scanResult
    vi.mocked(scanDirectory).mockResolvedValueOnce(scanResult)
    vi.mocked(scanDirectory).mockResolvedValueOnce([arch, empty, { ...notes, size_bytes: 2048 }])
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    await user.click(panel().getByRole('button', { name: 'Refresh' }))
    expect(await panel().findByText('2 KB (2,048 bytes)')).toBeInTheDocument()
  })

  it('keeps the tree and selection when the panel is closed and opened again', async () => {
    const user = await scannedAndSelected(/^notes\.txt/)
    await user.click(panel().getByRole('button', { name: 'Close Add files' }))
    const [headerButton] = screen.getAllByRole('button', { name: 'Add files' })
    await user.click(headerButton)
    expect(panel().getByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    expect(scanDirectory).toHaveBeenCalledTimes(1)
  })
})

describe('CorpusPage search in Add files', () => {
  async function scanned() {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await screen.findByRole('treeitem', { name: /^Arch/ })
    return { user, search: panel().getByRole('searchbox', { name: 'Search files and folders' }) }
  }

  const treeNames = () =>
    screen
      .getAllByRole('treeitem')
      .map((item) => item.querySelector('[class*="name"]')?.textContent)

  it('has no search box before a scan', async () => {
    await openAddFiles()
    expect(panel().queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('narrows the tree to matches and the folders containing them', async () => {
    const { user, search } = await scanned()
    await user.type(search, 's.md')
    expect(treeNames()).toEqual(['Knowledge', 'Arch', 'Dist', 's.md'])
    expect(screen.getByText('1 match')).toBeInTheDocument()
  })

  it('keeps the page totals for the whole scan', async () => {
    const { user, search } = await scanned()
    await user.type(search, 'notes')
    expect(screen.getByTestId('scan-summary')).toHaveTextContent('3 documents')
  })

  it('says when nothing matches', async () => {
    const { user, search } = await scanned()
    await user.type(search, 'zzz')
    expect(screen.queryAllByRole('treeitem')).toHaveLength(0)
    expect(screen.getByText('No files or folders match “zzz”')).toBeInTheDocument()
  })

  it('clears the search', async () => {
    const { user, search } = await scanned()
    await user.type(search, 'notes')
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(search).toHaveValue('')
    expect(screen.getAllByRole('treeitem')).toHaveLength(4)
  })
})

describe('CorpusPage adding files', () => {
  async function scannedAndSelected(name: RegExp) {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name }))
    return user
  }

  it('adds a file straight away and shows progress, keeping the panel open', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^notes\.txt/)
    vi.mocked(getJobs).mockResolvedValue([
      aJob({
        status: 'running',
        finished_at: null,
        payload: { path: 'C:\\Docs\\Knowledge\\notes.txt' },
      }),
    ])

    await user.click(panel().getByRole('button', { name: 'Add' }))

    expect(addToIndex).toHaveBeenCalledWith('C:/Docs/Knowledge/notes.txt')
    expect(await panel().findByRole('status', { name: '' })).toHaveTextContent(
      'Adding “notes.txt”…',
    )
    expect(screen.getByRole('dialog', { name: 'Add files' })).toBeInTheDocument()
  })

  it('reports the finished job and the file’s new status', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^notes\.txt/)
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ payload: { path: 'C:\\Docs\\Knowledge\\notes.txt' } }),
    ])
    vi.mocked(getDocuments).mockResolvedValue([
      aDocument({ name: 'notes.txt', path_key: 'c:/docs/knowledge/notes.txt' }),
    ])

    await user.click(panel().getByRole('button', { name: 'Add' }))

    expect(await panel().findByText('“notes.txt” was added.')).toBeInTheDocument()
    expect(await panel().findByRole('button', { name: 'Added' })).toBeDisabled()
    expect(panel().getByRole('button', { name: 'View in Corpus files' })).toBeEnabled()
  })

  it('closes the panel and opens an added file in Corpus files', async () => {
    vi.mocked(getDocuments).mockResolvedValue([
      aDocument({ id: 'other', name: 'other.pdf', path_key: 'c:/docs/other.pdf' }),
      aDocument({ id: 'notes', name: 'notes.txt', path_key: 'c:/docs/knowledge/notes.txt' }),
    ])
    const user = await scannedAndSelected(/^notes\.txt/)

    await user.click(await panel().findByRole('button', { name: 'View in Corpus files' }))

    expect(screen.queryByRole('dialog', { name: 'Add files' })).not.toBeInTheDocument()
    const row = await screen.findByRole('row', { current: true })
    expect(row).toHaveTextContent('notes.txt')
    expect(row).toHaveFocus()
  })

  it('shows why adding was rejected', async () => {
    vi.mocked(addToIndex).mockRejectedValue(new ApiError(404, "Path 'C:/x' does not exist."))
    const user = await scannedAndSelected(/^notes\.txt/)
    await user.click(panel().getByRole('button', { name: 'Add' }))
    expect(
      await panel().findByText("Couldn't add “notes.txt”: Path 'C:/x' does not exist."),
    ).toBeInTheDocument()
  })

  it('asks for confirmation before adding a folder', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^Arch/)

    await user.click(panel().getByRole('button', { name: 'Add folder' }))
    const dialog = screen.getByRole('dialog', { name: 'Add folder' })
    expect(dialog).toHaveTextContent('2 documents found')
    expect(addToIndex).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Add 2 documents' }))
    expect(screen.queryByRole('dialog', { name: 'Add folder' })).not.toBeInTheDocument()
    expect(addToIndex).toHaveBeenCalledWith('C:/Docs/Knowledge/Arch')
  })

  it('does not add a folder when the confirmation is cancelled', async () => {
    const user = await scannedAndSelected(/^Arch/)
    await user.click(panel().getByRole('button', { name: 'Add folder' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Add folder' })).not.toBeInTheDocument()
    expect(addToIndex).not.toHaveBeenCalled()
  })

  it('closes only the confirmation on Escape, not the panel', async () => {
    const user = await scannedAndSelected(/^Arch/)
    await user.click(panel().getByRole('button', { name: 'Add folder' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Add folder' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add files' })).toBeInTheDocument()
  })

  it('opens the jobs from the progress banner', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^notes\.txt/)
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ payload: { path: 'C:\\Docs\\Knowledge\\notes.txt' } }),
    ])
    await user.click(panel().getByRole('button', { name: 'Add' }))
    await user.click(await panel().findByRole('button', { name: 'View jobs' }))
    expect(onViewJobs).toHaveBeenCalled()
  })
})

describe('CorpusPage after a page reload', () => {
  it('rescans the folder that was open and keeps the selection', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const user = await openAddFiles()
    await scan(user, 'C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    screen.getByRole('dialog', { name: 'Add files' })
    document.body.innerHTML = ''

    await openAddFiles()

    expect(panel().getByRole('textbox', { name: 'Source directory' })).toHaveValue(
      'C:/Docs/Knowledge',
    )
    expect(await panel().findByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    expect(scanDirectory).toHaveBeenLastCalledWith('C:/Docs/Knowledge')
  })

  it('starts empty when nothing was stored', async () => {
    await openAddFiles()
    expect(panel().getByText('Choose a source directory and press Scan')).toBeInTheDocument()
    expect(scanDirectory).not.toHaveBeenCalled()
  })

  it('ignores a stored folder in an unexpected format', async () => {
    localStorage.setItem(SCANNED_KEY, '42')
    await openAddFiles()
    expect(panel().getByText('Choose a source directory and press Scan')).toBeInTheDocument()
    expect(scanDirectory).not.toHaveBeenCalled()
  })
})
