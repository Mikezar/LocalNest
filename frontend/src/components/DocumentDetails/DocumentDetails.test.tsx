import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { DocumentDetails } from './DocumentDetails'
import { formatDate } from '../../lib/format'
import { getDocumentChunks } from '../../api/client'
import { aDocument, aDocumentIndex } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getDocumentChunks: vi.fn(),
}))

describe('DocumentDetails', () => {
  it('shows where the document is and when it was added', () => {
    const document = aDocument()
    render(<DocumentDetails document={document} indexes={null} onClose={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'a.pdf' })).toBeInTheDocument()
    expect(screen.getByText(document.display_path)).toBeInTheDocument()
    expect(screen.getByText(formatDate(document.created_at))).toBeInTheDocument()
  })

  it('shows how the document stands in each index, sorted by name', () => {
    render(
      <DocumentDetails
        document={aDocument()}
        onClose={vi.fn()}
        indexes={[
          aDocumentIndex({ index_id: 'b', index_name: 'MiniLM · 512', status: 'pending' }),
          aDocumentIndex(),
          aDocumentIndex({
            index_id: 'c',
            index_name: 'bge · 256',
            status: 'failed',
            chunk_count: null,
            error: "Couldn't read 'a.pdf': broken",
          }),
        ]}
      />,
    )
    const section = screen.getByRole('region', { name: 'Indexes' })
    const rows = within(section).getAllByRole('listitem')
    expect(rows.map((row) => row.firstChild?.textContent)).toEqual([
      'bge · 256',
      'MiniLM · 256',
      'MiniLM · 512',
    ])
    expect(rows[0]).toHaveTextContent('Failed')
    expect(rows[0]).toHaveTextContent("Couldn't read 'a.pdf': broken")
    expect(rows[1]).toHaveTextContent('Indexed')
    expect(rows[1]).toHaveTextContent(`12 chunks · ${formatDate('2026-12-29T10:02:11+00:00')}`)
    expect(rows[2]).toHaveTextContent('Pending')
  })

  it('says when the document is in no index yet', () => {
    render(<DocumentDetails document={aDocument()} indexes={[]} onClose={vi.fn()} />)
    expect(screen.getByText('Not in any index yet.')).toBeInTheDocument()
  })

  it('offers chunks only from the indexes that have the file', async () => {
    vi.mocked(getDocumentChunks).mockResolvedValue([])
    const user = userEvent.setup()
    renderWithProviders(
      <DocumentDetails
        document={aDocument()}
        onClose={vi.fn()}
        indexes={[
          aDocumentIndex(),
          aDocumentIndex({ index_id: 'b', index_name: 'MiniLM · 512', status: 'pending' }),
        ]}
      />,
    )

    await user.click(screen.getByRole('tab', { name: 'Chunks' }))

    const picker = screen.getByRole('combobox', { name: 'Index' })
    expect(
      within(picker)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['MiniLM · 256'])
    expect(screen.getByRole('tab', { name: 'Chunks' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the file itself in the Preview tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <DocumentDetails
        document={aDocument({ extension: '.pdf' })}
        onClose={vi.fn()}
        indexes={[]}
      />,
    )

    await user.click(screen.getByRole('tab', { name: 'Preview' }))

    expect(screen.getByTitle('Preview of a.pdf')).toHaveAttribute(
      'src',
      '/api/documents/doc-1/file',
    )
    expect(screen.getByRole('tab', { name: 'Preview' })).toHaveAttribute('aria-selected', 'true')
  })

  it('closes', async () => {
    const onClose = vi.fn()
    render(<DocumentDetails document={aDocument()} indexes={null} onClose={onClose} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close details' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('offers to remove the file from the corpus when given a handler', async () => {
    const onRemove = vi.fn()
    render(
      <DocumentDetails document={aDocument()} indexes={[]} onClose={vi.fn()} onRemove={onRemove} />,
    )
    expect(screen.queryByText('The file on disk is not touched')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remove from corpus' }))
    expect(onRemove).toHaveBeenCalled()
  })

  it('has no remove button without a handler', () => {
    render(<DocumentDetails document={aDocument()} indexes={[]} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Remove from corpus' })).not.toBeInTheDocument()
  })
})
