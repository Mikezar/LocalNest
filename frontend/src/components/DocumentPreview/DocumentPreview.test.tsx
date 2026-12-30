import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DocumentPreview } from './DocumentPreview'
import { getDocumentBytes, getDocumentText } from '../../api/client'
import { docxToHtml } from '../../lib/docx'
import { aDocument } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getDocumentText: vi.fn(),
  getDocumentBytes: vi.fn(),
}))
vi.mock('../../lib/docx', () => ({ docxToHtml: vi.fn() }))

beforeEach(() => {
  vi.mocked(getDocumentText).mockReset()
  vi.mocked(getDocumentBytes).mockReset()
  vi.mocked(docxToHtml).mockReset()
})

describe('DocumentPreview', () => {
  it('shows a PDF in the browser viewer, served by the backend', () => {
    renderWithProviders(<DocumentPreview document={aDocument({ extension: '.pdf' })} />)
    const frame = screen.getByTitle('Preview of a.pdf')
    expect(frame.tagName).toBe('IFRAME')
    expect(frame).toHaveAttribute('src', '/api/documents/doc-1/file')
    expect(getDocumentText).not.toHaveBeenCalled()
  })

  it('shows a text file as written', async () => {
    vi.mocked(getDocumentText).mockResolvedValue('alpha\n\nbeta')
    renderWithProviders(
      <DocumentPreview document={aDocument({ name: 'notes.txt', extension: '.txt' })} />,
    )
    const text = await screen.findByLabelText('File text')
    expect(text).toHaveTextContent('alpha beta')
    expect(text.textContent).toBe('alpha\n\nbeta')
    expect(getDocumentText).toHaveBeenCalledWith('doc-1')
  })

  it('says when a text file is empty', async () => {
    vi.mocked(getDocumentText).mockResolvedValue('')
    renderWithProviders(<DocumentPreview document={aDocument({ extension: '.md' })} />)
    expect(await screen.findByText('This file is empty.')).toBeInTheDocument()
  })

  it('renders a Word file from its bytes', async () => {
    const bytes = new Uint8Array([80, 75]).buffer
    vi.mocked(getDocumentBytes).mockResolvedValue(bytes)
    vi.mocked(docxToHtml).mockResolvedValue('<h1>Title</h1><p>Body text.</p>')
    renderWithProviders(
      <DocumentPreview document={aDocument({ name: 'spec.docx', extension: '.docx' })} />,
    )

    const rendered = await screen.findByLabelText('File text')
    expect(within(rendered).getByRole('heading', { name: 'Title' })).toBeInTheDocument()
    expect(rendered).toHaveTextContent('Body text.')
    expect(docxToHtml).toHaveBeenCalledWith(bytes)
    expect(getDocumentText).not.toHaveBeenCalled()
  })

  it('has no inline preview for an unknown file type', () => {
    renderWithProviders(<DocumentPreview document={aDocument({ extension: '.odt' })} />)
    expect(screen.getByText('No inline preview for this file type.')).toBeInTheDocument()
    expect(getDocumentText).not.toHaveBeenCalled()
    expect(getDocumentBytes).not.toHaveBeenCalled()
  })

  it('does not ask for a file that is gone from disk', () => {
    renderWithProviders(
      <DocumentPreview document={aDocument({ extension: '.txt', status: 'missing' })} />,
    )
    expect(screen.getByText('The file is not on disk.')).toBeInTheDocument()
    expect(getDocumentText).not.toHaveBeenCalled()
  })

  it('shows the error when the file cannot be read', async () => {
    vi.mocked(getDocumentText).mockRejectedValue(new Error('The file is not on disk'))
    renderWithProviders(<DocumentPreview document={aDocument({ extension: '.txt' })} />)
    expect(await screen.findByText('The file is not on disk')).toBeInTheDocument()
  })
})
