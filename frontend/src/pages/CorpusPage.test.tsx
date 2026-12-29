import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CorpusPage, SCANNED_KEY, TAB_KEY } from './CorpusPage'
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

async function scan(path: string) {
  const user = userEvent.setup()
  await user.type(screen.getByRole('textbox', { name: 'Source directory' }), path)
  await user.click(screen.getByRole('button', { name: 'Scan' }))
  return user
}

describe('CorpusPage', () => {
  it('asks for a source directory before the first scan', () => {
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    expect(screen.getByText('Choose a source directory and press Scan')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Scan' })).toBeDisabled()
  })

  it('scans the typed path and shows the totals', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    await scan('C:/Docs/Knowledge')
    expect(scanDirectory).toHaveBeenCalledWith('C:/Docs/Knowledge')
    expect(await screen.findByTestId('scan-summary')).toHaveTextContent('3 documents · 3 folders')
  })

  it('disables Scan while a scan is running', async () => {
    vi.mocked(scanDirectory).mockReturnValue(new Promise(() => {}))
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    await scan('C:/Docs')
    expect(screen.getByRole('button', { name: 'Scan' })).toBeDisabled()
  })

  it('shows the API error and retries', async () => {
    vi.mocked(scanDirectory).mockRejectedValue(new ApiError(404, 'Directory not found'))
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/nope')
    expect(await screen.findByText('Directory not found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(scanDirectory).toHaveBeenCalledTimes(2)
  })

  it('shows an unreachable backend instead of a blank page', async () => {
    vi.mocked(scanDirectory).mockRejectedValue(new ApiError(0, 'Backend unreachable'))
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    await scan('C:/Docs')
    expect(await screen.findByText('Backend unreachable')).toBeInTheDocument()
  })

  it('remembers scanned folders in the recent list', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await screen.findByTestId('scan-summary')
    await user.click(screen.getByRole('button', { name: 'Recent folders' }))
    expect(screen.getByRole('button', { name: 'C:/Docs/Knowledge' })).toBeInTheDocument()
  })

  it('refreshes the last scan', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    expect(await screen.findByTestId('scan-summary')).toHaveTextContent('3 documents')
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(scanDirectory).toHaveBeenCalledTimes(2)
  })
})

describe('CorpusPage selection', () => {
  it('shows details for the clicked file', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    expect(screen.getByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    expect(screen.getByText('Text Document')).toBeInTheDocument()
  })
})

describe('CorpusPage folder picker', () => {
  it('fills the source directory from the picker without scanning', async () => {
    vi.mocked(getDrives).mockResolvedValue([
      { name: 'C:/', path: 'C:/', kind: 'drive', modified_at: '' },
    ])
    vi.mocked(listDirectory).mockResolvedValue([])
    const user = userEvent.setup()
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    await user.click(screen.getByRole('button', { name: 'Browse folders' }))
    await user.click(await screen.findByRole('button', { name: 'C:/' }))
    await screen.findByText('No subfolders')
    await user.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Source directory' })).toHaveValue('C:/')
    expect(scanDirectory).not.toHaveBeenCalled()
  })
})

describe('CorpusPage review fixes', () => {
  it('re-scans a folder that was scanned before', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/A')
    await screen.findByTestId('scan-summary')
    const input = screen.getByRole('textbox', { name: 'Source directory' })
    await user.clear(input)
    await user.type(input, 'C:/B')
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    await user.clear(input)
    await user.type(input, 'C:/A')
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    await vi.waitFor(() => expect(scanDirectory).toHaveBeenCalledTimes(3))
  })

  it('drops a selection that no longer exists after Refresh', async () => {
    vi.mocked(scanDirectory).mockResolvedValueOnce(scanResult)
    vi.mocked(scanDirectory).mockResolvedValueOnce(scanResult.filter((n) => n.name !== 'notes.txt'))
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    expect(screen.getByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText('Select a file or folder to see details')).toBeInTheDocument()
  })

  it('shows refreshed data for the selected node', async () => {
    const [arch, empty, notes] = scanResult
    vi.mocked(scanDirectory).mockResolvedValueOnce(scanResult)
    vi.mocked(scanDirectory).mockResolvedValueOnce([arch, empty, { ...notes, size_bytes: 2048 }])
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText('2 KB (2,048 bytes)')).toBeInTheDocument()
  })
})

describe('CorpusPage search', () => {
  async function scanned() {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await screen.findByRole('treeitem', { name: /^Arch/ })
    return { user, search: screen.getByRole('searchbox', { name: 'Search files and folders' }) }
  }

  const treeNames = () =>
    screen
      .getAllByRole('treeitem')
      .map((item) => item.querySelector('[class*="name"]')?.textContent)

  it('has no search box before a scan', () => {
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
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
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name }))
    return user
  }

  it('adds a file straight away and shows progress without leaving Browse', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^notes\.txt/)
    vi.mocked(getJobs).mockResolvedValue([
      aJob({
        status: 'running',
        finished_at: null,
        payload: { path: 'C:\\Docs\\Knowledge\\notes.txt' },
      }),
    ])

    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(addToIndex).toHaveBeenCalledWith('C:/Docs/Knowledge/notes.txt')
    expect(await screen.findByRole('status', { name: '' })).toHaveTextContent('Adding “notes.txt”…')
    expect(screen.getByRole('tab', { name: 'Browse files' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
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

    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(await screen.findByText('“notes.txt” was added.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Added' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'View in Corpus files' })).toBeEnabled()
  })

  it('opens the Corpus at an added file', async () => {
    vi.mocked(getDocuments).mockResolvedValue([
      aDocument({ id: 'other', name: 'other.pdf', path_key: 'c:/docs/other.pdf' }),
      aDocument({ id: 'notes', name: 'notes.txt', path_key: 'c:/docs/knowledge/notes.txt' }),
    ])
    const user = await scannedAndSelected(/^notes\.txt/)

    await user.click(await screen.findByRole('button', { name: 'View in Corpus files' }))

    expect(screen.getByRole('tab', { name: /^Corpus files/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const row = await screen.findByRole('row', { current: true })
    expect(row).toHaveTextContent('notes.txt')
    expect(row).toHaveFocus()
  })

  it('shows why adding was rejected', async () => {
    vi.mocked(addToIndex).mockRejectedValue(new ApiError(404, "Path 'C:/x' does not exist."))
    const user = await scannedAndSelected(/^notes\.txt/)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(
      await screen.findByText("Couldn't add “notes.txt”: Path 'C:/x' does not exist."),
    ).toBeInTheDocument()
  })

  it('asks for confirmation before adding a folder', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^Arch/)

    await user.click(screen.getByRole('button', { name: 'Add folder' }))
    const dialog = screen.getByRole('dialog', { name: 'Add folder' })
    expect(dialog).toHaveTextContent('2 documents found')
    expect(addToIndex).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Add 2 documents' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(addToIndex).toHaveBeenCalledWith('C:/Docs/Knowledge/Arch')
  })

  it('does not add a folder when the confirmation is cancelled', async () => {
    const user = await scannedAndSelected(/^Arch/)
    await user.click(screen.getByRole('button', { name: 'Add folder' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(addToIndex).not.toHaveBeenCalled()
  })

  it('opens the jobs from the progress banner', async () => {
    vi.mocked(addToIndex).mockResolvedValue({ job_id: 'job-1', status: 'queued' })
    const user = await scannedAndSelected(/^notes\.txt/)
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ payload: { path: 'C:\\Docs\\Knowledge\\notes.txt' } }),
    ])
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(await screen.findByRole('button', { name: 'View jobs' }))
    expect(onViewJobs).toHaveBeenCalled()
  })
})

describe('CorpusPage tabs', () => {
  it('keeps the Browse tree and selection when switching tabs', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))

    await user.click(screen.getByRole('tab', { name: /^Corpus files/ }))
    expect(await screen.findByRole('heading', { name: 'Corpus files' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Browse files' }))

    expect(screen.getByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    expect(scanDirectory).toHaveBeenCalledTimes(1)
  })

  it('lists added documents in the Corpus files tab', async () => {
    vi.mocked(getDocuments).mockResolvedValue([aDocument({ name: 'FastAPI.pdf' })])
    const user = userEvent.setup()
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    await user.click(screen.getByRole('tab', { name: /^Corpus files/ }))
    expect(await screen.findByText('FastAPI.pdf')).toBeInTheDocument()
  })

  it('counts the added files on the Added tab', async () => {
    vi.mocked(getDocuments).mockResolvedValue([aDocument(), aDocument({ id: 'doc-2' })])
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    expect(await screen.findByRole('tab', { name: 'Corpus files, 2' })).toBeInTheDocument()
  })
})

describe('CorpusPage after a page reload', () => {
  it('rescans the folder that was open and keeps the selection and tab', async () => {
    vi.mocked(scanDirectory).mockResolvedValue(scanResult)
    const first = renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    const user = await scan('C:/Docs/Knowledge')
    await user.click(await screen.findByRole('treeitem', { name: /^notes\.txt/ }))
    await user.click(screen.getByRole('tab', { name: /^Corpus files/ }))
    first.unmount()

    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)

    expect(screen.getByRole('tab', { name: /^Corpus files/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('textbox', { name: 'Source directory', hidden: true })).toHaveValue(
      'C:/Docs/Knowledge',
    )
    await user.click(screen.getByRole('tab', { name: 'Browse files' }))
    expect(await screen.findByRole('heading', { name: 'notes.txt' })).toBeInTheDocument()
    expect(scanDirectory).toHaveBeenLastCalledWith('C:/Docs/Knowledge')
  })

  it('starts empty when nothing was stored', () => {
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    expect(screen.getByText('Choose a source directory and press Scan')).toBeInTheDocument()
    expect(scanDirectory).not.toHaveBeenCalled()
  })

  it('ignores stored values in an unexpected format', () => {
    localStorage.setItem(SCANNED_KEY, '42')
    localStorage.setItem(TAB_KEY, '"settings"')
    renderWithProviders(<CorpusPage onViewJobs={onViewJobs} />)
    expect(screen.getByRole('tab', { name: 'Browse files' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(scanDirectory).not.toHaveBeenCalled()
  })
})
