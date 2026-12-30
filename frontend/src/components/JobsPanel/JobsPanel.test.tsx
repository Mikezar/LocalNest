import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { JobsPanel } from './JobsPanel'
import { ApiError, getIndexes, getJobs } from '../../api/client'
import { formatDate } from '../../lib/format'
import { aJob, anIndex } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getJobs: vi.fn(),
  getIndexes: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(getJobs).mockReset()
  vi.mocked(getIndexes).mockReset().mockResolvedValue([anIndex()])
})

function rows() {
  return screen.getAllByRole('row').slice(1)
}

describe('JobsPanel', () => {
  it('explains what to do when there are no jobs', async () => {
    vi.mocked(getJobs).mockResolvedValue([])
    renderWithProviders(<JobsPanel />)
    expect(await screen.findByText(/No jobs yet/)).toBeInTheDocument()
  })

  it('lists jobs with their status, item, type and times', async () => {
    const job = aJob()
    vi.mocked(getJobs).mockResolvedValue([job])
    renderWithProviders(<JobsPanel />)

    const [row] = await screen.findAllByRole('row').then((all) => all.slice(1))
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('Completed')
    expect(cells[1]).toHaveTextContent('Arch')
    expect(cells[1]).toHaveTextContent('C:\\Docs\\Knowledge\\Arch')
    expect(cells[2]).toHaveTextContent('Add files')
    expect(cells[2]).toHaveAttribute(
      'title',
      'Saves the details of the selected files for later indexing and sync',
    )
    expect(screen.getByText('Completed')).toHaveAttribute('title', 'Finished successfully')
    expect(cells[3]).toHaveTextContent(formatDate(job.created_at))
    expect(cells[4]).toHaveTextContent('3 s')
  })

  it('shows the error of a failed job', async () => {
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ status: 'failed', error: "FileNotFoundError: Path 'C:\\gone' no longer exists." }),
    ])
    renderWithProviders(<JobsPanel />)
    expect(
      await screen.findByText("FileNotFoundError: Path 'C:\\gone' no longer exists."),
    ).toBeInTheDocument()
  })

  it('describes a sync job as covering the whole corpus', async () => {
    vi.mocked(getJobs).mockResolvedValue([aJob({ kind: 'sync', payload: {} })])
    renderWithProviders(<JobsPanel />)

    const [row] = await screen.findAllByRole('row').then((all) => all.slice(1))
    const cells = within(row).getAllByRole('cell')
    expect(cells[1]).toHaveTextContent('Corpus')
    expect(cells[1]).toHaveTextContent('Every added file')
    expect(cells[2]).toHaveTextContent('Sync files')
    expect(cells[2]).toHaveAttribute('title', 'Checks every added file for changes on disk')
  })

  it('says what unfinished jobs are doing', async () => {
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ id: 'a', status: 'running', finished_at: null }),
      aJob({ id: 'b', status: 'queued', started_at: null, finished_at: null }),
    ])
    renderWithProviders(<JobsPanel />)
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    expect(rows()[0]).toHaveTextContent('In progress')
    expect(rows()[1]).toHaveTextContent('Waiting')
    expect(screen.getByText(/2 in progress/)).toBeInTheDocument()
  })

  it('shows an error and retries', async () => {
    const user = userEvent.setup()
    vi.mocked(getJobs).mockRejectedValueOnce(new ApiError(0, 'Backend unreachable'))
    vi.mocked(getJobs).mockResolvedValue([])
    renderWithProviders(<JobsPanel />)
    await user.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/No jobs yet/)).toBeInTheDocument()
  })

  it('refreshes on demand', async () => {
    const user = userEvent.setup()
    vi.mocked(getJobs).mockResolvedValue([])
    renderWithProviders(<JobsPanel />)
    await screen.findByText(/No jobs yet/)
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(getJobs).toHaveBeenCalledTimes(2)
  })

  it('names an index job after the index it builds', async () => {
    vi.mocked(getJobs).mockResolvedValue([
      aJob({ kind: 'index', payload: { index_id: 'index-1' } }),
      aJob({ id: 'job-2', kind: 'index', payload: { index_id: 'gone' } }),
    ])
    renderWithProviders(<JobsPanel />)
    expect(await screen.findByText('MiniLM · 256')).toBeInTheDocument()
    const [built, deleted] = rows()
    expect(built).toHaveTextContent('all-MiniLM-L6-v2 · 256 tokens')
    expect(deleted).toHaveTextContent('Deleted index')
  })
})
