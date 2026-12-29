import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { LibraryTabs } from './LibraryTabs'

describe('LibraryTabs', () => {
  it('marks the active tab', () => {
    render(<LibraryTabs active="browse" onChange={vi.fn()} addedCount={null} />)
    expect(screen.getByRole('tab', { name: 'Browse files' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tab', { name: 'Corpus files' })).toHaveAttribute(
      'aria-selected',
      'false',
    )
  })

  it('switches tabs on click', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<LibraryTabs active="browse" onChange={onChange} addedCount={null} />)
    await user.click(screen.getByRole('tab', { name: 'Corpus files' }))
    expect(onChange).toHaveBeenCalledWith('documents')
  })

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<LibraryTabs active="browse" onChange={onChange} addedCount={null} />)
    await user.click(screen.getByRole('tab', { name: 'Browse files' }))
    onChange.mockClear()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('documents')
    expect(screen.getByRole('tab', { name: 'Corpus files' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(onChange).toHaveBeenLastCalledWith('browse')
    await user.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith('documents')
  })

  it('counts the added files once they are known', () => {
    render(<LibraryTabs active="browse" onChange={vi.fn()} addedCount={214} />)
    expect(screen.getByRole('tab', { name: 'Corpus files, 214' })).toBeInTheDocument()
  })
})
