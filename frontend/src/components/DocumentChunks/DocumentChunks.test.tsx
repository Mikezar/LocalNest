import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DocumentChunks } from './DocumentChunks'
import { getDocumentChunks } from '../../api/client'
import type { DocumentChunk } from '../../api/types'
import { aDocumentIndex } from '../../test/fixtures'
import { renderWithProviders } from '../../test/utils'

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getDocumentChunks: vi.fn(),
}))

const chunk = (ordinal: number, headings: string[], text: string): DocumentChunk => ({
  chunk_id: `chunk-${ordinal}`,
  ordinal,
  headings,
  text,
})

const small = aDocumentIndex({ index_id: 'small', index_name: 'MiniLM · 128' })
const large = aDocumentIndex({ index_id: 'large', index_name: 'MiniLM · 512' })

beforeEach(() => {
  vi.mocked(getDocumentChunks)
    .mockReset()
    .mockImplementation(async (indexId) =>
      indexId === 'small'
        ? [
            chunk(0, ['Install'], 'Run the installer.'),
            chunk(1, ['Install', 'Windows'], 'Double-click setup.exe.'),
          ]
        : [chunk(0, [], 'Run the installer. Double-click setup.exe.')],
    )
})

describe('DocumentChunks', () => {
  it('lists the chunks of the first index, in order, with their headings', async () => {
    renderWithProviders(<DocumentChunks documentId="doc-1" indexes={[large, small]} />)

    const items = await screen.findAllByRole('listitem')
    expect(getDocumentChunks).toHaveBeenCalledWith('small', 'doc-1')
    expect(screen.getByText('2 chunks')).toBeInTheDocument()
    expect(items[0]).toHaveTextContent('#1')
    expect(items[0]).toHaveTextContent('Install')
    expect(items[0]).toHaveTextContent('Run the installer.')
    expect(within(items[1]).getByText('Install › Windows')).toBeInTheDocument()
  })

  it('switches to another index to compare how it chunked the file', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DocumentChunks documentId="doc-1" indexes={[small, large]} />)
    await screen.findByText('2 chunks')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Index' }), 'MiniLM · 512')

    expect(await screen.findByText('1 chunk')).toBeInTheDocument()
    expect(getDocumentChunks).toHaveBeenLastCalledWith('large', 'doc-1')
  })

  it('offers Show more only for a chunk whose text is cut off', async () => {
    // jsdom has no layout, so pretend the Windows chunk is taller than its three lines.
    const scrollHeight = vi
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.textContent?.includes('setup.exe') ? 120 : 0
      })
    const user = userEvent.setup()
    renderWithProviders(<DocumentChunks documentId="doc-1" indexes={[small]} />)
    const [short, long] = await screen.findAllByRole('listitem')

    expect(within(short).queryByRole('button')).not.toBeInTheDocument()
    await user.click(within(long).getByRole('button', { name: 'Show more' }))
    await user.click(within(long).getByRole('button', { name: 'Show less' }))
    expect(within(long).getByRole('button', { name: 'Show more' })).toBeInTheDocument()

    scrollHeight.mockRestore()
  })

  it('explains that there are no chunks until an index has the file', () => {
    renderWithProviders(<DocumentChunks documentId="doc-1" indexes={[]} />)
    expect(screen.getByText(/Not indexed yet/)).toBeInTheDocument()
    expect(getDocumentChunks).not.toHaveBeenCalled()
  })
})
