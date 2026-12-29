import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { DetailsPane } from './DetailsPane'
import { formatDate } from '../../lib/format'
import type { TreeNode } from '../../lib/tree'
import { aDocument, aJob, arch, empty } from '../../test/fixtures'

const fastApi: TreeNode = {
  path: 'C:/Docs/Knowledge/Python/FastAPI.pdf',
  name: 'FastAPI.pdf',
  kind: 'file',
  modified_at: '2026-11-25T09:14:00Z',
  extension: '.pdf',
  size_bytes: 3_259_302,
}

function field(label: string) {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling
}

describe('DetailsPane', () => {
  it('prompts for a selection when nothing is selected', () => {
    render(<DetailsPane node={null} onClose={vi.fn()} />)
    expect(screen.getByText('Select a file or folder to see details')).toBeInTheDocument()
  })

  it('shows file details', () => {
    render(<DetailsPane node={fastApi} onClose={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'FastAPI.pdf' })).toBeInTheDocument()
    expect(screen.getByText('Document')).toBeInTheDocument()
    expect(field('Path')).toHaveTextContent('C:/Docs/Knowledge/Python/FastAPI.pdf')
    expect(field('Size')).toHaveTextContent('3.1 MB (3,259,302 bytes)')
    expect(field('Extension')).toHaveTextContent('.pdf')
    expect(field('Modified')).toHaveTextContent(formatDate('2026-11-25T09:14:00Z'))
    expect(field('Type')).toHaveTextContent('PDF Document')
    expect(screen.getByText('Not added')).toBeInTheDocument()
  })

  it('shows unbuilt features as coming soon', () => {
    render(<DetailsPane node={fastApi} onClose={vi.fn()} />)
    expect(screen.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows no placeholder buttons that do nothing', () => {
    render(<DetailsPane node={fastApi} onClose={vi.fn()} onAddToIndex={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument()
  })

  it('adds a file', async () => {
    const user = userEvent.setup()
    const onAddToIndex = vi.fn()
    render(<DetailsPane node={fastApi} onClose={vi.fn()} onAddToIndex={onAddToIndex} />)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(onAddToIndex).toHaveBeenCalledWith(fastApi)
  })

  it('offers to add a folder', async () => {
    const user = userEvent.setup()
    const onAddToIndex = vi.fn()
    render(<DetailsPane node={arch} onClose={vi.fn()} onAddToIndex={onAddToIndex} />)
    await user.click(screen.getByRole('button', { name: 'Add folder' }))
    expect(onAddToIndex).toHaveBeenCalledWith(arch)
  })

  it('explains why an empty folder cannot be added', () => {
    render(<DetailsPane node={empty} onClose={vi.fn()} onAddToIndex={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Add folder' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('This folder has no supported documents.')
  })

  it('disables adding while the request is being sent', () => {
    render(<DetailsPane node={fastApi} onClose={vi.fn()} submitting onAddToIndex={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled()
  })

  it('shows a job in progress for this path', () => {
    const coverage = { job: aJob({ status: 'running', finished_at: null }), direct: true }
    render(
      <DetailsPane node={fastApi} onClose={vi.fn()} coverage={coverage} onAddToIndex={vi.fn()} />,
    )
    expect(screen.getByText('Adding…', { selector: '[data-tone]' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled()
  })

  it.each([
    ['new', 'Added'],
    ['indexed', 'Indexed'],
    ['stale', 'Changed'],
    ['missing', 'Missing'],
  ] as const)('shows an added file as %s and does not offer to add it again', (status, label) => {
    const document = aDocument({ status })
    render(
      <DetailsPane node={fastApi} onClose={vi.fn()} document={document} onAddToIndex={vi.fn()} />,
    )
    expect(screen.getByText(label, { selector: '[data-tone]' })).toBeInTheDocument()
    expect(screen.getByText(`Added ${formatDate(document.created_at)}`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Added' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
  })

  it('links an added file to its entry in the Added list', async () => {
    const user = userEvent.setup()
    const document = aDocument()
    const onShowInIndex = vi.fn()
    render(
      <DetailsPane
        node={fastApi}
        onClose={vi.fn()}
        document={document}
        onAddToIndex={vi.fn()}
        onShowInIndex={onShowInIndex}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'View in Corpus files' }))
    expect(onShowInIndex).toHaveBeenCalledWith(document)
  })

  it('shows a fully added folder and does not offer to add it again', () => {
    const job = aJob({ payload: { path: 'C:\\Docs\\Knowledge' } })
    render(
      <DetailsPane
        node={arch}
        onClose={vi.fn()}
        registered={2}
        coverage={{ job, direct: false }}
        onAddToIndex={vi.fn()}
      />,
    )
    expect(screen.getByText('Added', { selector: '[data-tone]' })).toBeInTheDocument()
    expect(
      screen.getByText(`2 documents, last added with “Knowledge” ${formatDate(job.created_at)}`),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All added' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'View in Corpus files' })).not.toBeInTheDocument()
  })

  it('shows the Corpus files link only for an added file, next to the button', () => {
    render(
      <DetailsPane
        node={fastApi}
        onClose={vi.fn()}
        document={aDocument()}
        onAddToIndex={vi.fn()}
        onShowInIndex={vi.fn()}
      />,
    )
    const link = screen.getByRole('button', { name: 'View in Corpus files' })
    expect(link.parentElement).toBe(screen.getByRole('button', { name: 'Added' }).parentElement)
  })

  it('offers to add only the new files of a partly added folder', async () => {
    const user = userEvent.setup()
    const onAddToIndex = vi.fn()
    render(<DetailsPane node={arch} onClose={vi.fn()} registered={1} onAddToIndex={onAddToIndex} />)
    expect(screen.getByText('Partly added')).toBeInTheDocument()
    expect(screen.getByText('1 of 2 documents')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add 1 new file' }))
    expect(onAddToIndex).toHaveBeenCalledWith(arch)
  })

  it('shows why the last attempt failed', () => {
    const job = aJob({ status: 'failed', error: "FileNotFoundError: Path 'X' no longer exists." })
    render(<DetailsPane node={fastApi} onClose={vi.fn()} coverage={{ job, direct: true }} />)
    expect(screen.getByText('Failed to add')).toBeInTheDocument()
    expect(screen.getByText("FileNotFoundError: Path 'X' no longer exists.")).toBeInTheDocument()
  })

  it('shows folder details', () => {
    render(<DetailsPane node={arch} onClose={vi.fn()} />)
    expect(screen.getByText('Folder')).toBeInTheDocument()
    expect(field('Items')).toHaveTextContent('2')
    expect(field('Size')).toHaveTextContent('2.3 MB')
    expect(screen.queryByText('Extension', { selector: 'dt' })).not.toBeInTheDocument()
  })

  it('copies the path to the clipboard', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    render(<DetailsPane node={fastApi} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Copy path' }))
    expect(writeText).toHaveBeenCalledWith('C:/Docs/Knowledge/Python/FastAPI.pdf')
  })

  it('closes', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<DetailsPane node={fastApi} onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Close details' }))
    expect(onClose).toHaveBeenCalled()
  })
})
