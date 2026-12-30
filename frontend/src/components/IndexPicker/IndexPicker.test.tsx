import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { IndexPicker } from './IndexPicker'
import { aDocumentIndex } from '../../test/fixtures'

const small = aDocumentIndex({ index_id: 'small', index_name: 'MiniLM · 128' })
const large = aDocumentIndex({ index_id: 'large', index_name: 'MiniLM · 512' })
const bge = aDocumentIndex({ index_id: 'bge', index_name: 'bge · 256' })

describe('IndexPicker', () => {
  it('offers the indexes sorted by name with the given one chosen', () => {
    render(<IndexPicker indexes={[large, small, bge]} value="large" onChange={vi.fn()} />)
    const picker = screen.getByRole('combobox', { name: 'Index' })
    expect(
      within(picker)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['bge · 256', 'MiniLM · 128', 'MiniLM · 512'])
    expect(picker).toHaveValue('large')
  })

  it('reports the picked index', async () => {
    const onChange = vi.fn()
    render(<IndexPicker indexes={[small, large]} value="small" onChange={onChange} />)
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: 'Index' }), 'MiniLM · 512')
    expect(onChange).toHaveBeenCalledWith('large')
  })
})
