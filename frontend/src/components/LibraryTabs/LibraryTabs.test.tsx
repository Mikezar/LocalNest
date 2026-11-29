import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { LibraryTabs } from './LibraryTabs'

describe('LibraryTabs', () => {
  it('marks the active tab', () => {
    render(<LibraryTabs active="browse" onChange={vi.fn()} activeJobs={0} />)
    expect(screen.getByRole('tab', { name: 'Browse files' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tab', { name: 'Jobs' })).toHaveAttribute('aria-selected', 'false')
  })

  it('switches tabs on click', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<LibraryTabs active="browse" onChange={onChange} activeJobs={0} />)
    await user.click(screen.getByRole('tab', { name: 'Jobs' }))
    expect(onChange).toHaveBeenCalledWith('jobs')
  })

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<LibraryTabs active="browse" onChange={onChange} activeJobs={0} />)
    await user.click(screen.getByRole('tab', { name: 'Browse files' }))
    onChange.mockClear()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('documents')
    expect(screen.getByRole('tab', { name: 'Library' })).toHaveFocus()
    await user.keyboard('{End}')
    expect(onChange).toHaveBeenLastCalledWith('jobs')
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('browse')
  })

  it('counts jobs in progress', () => {
    render(<LibraryTabs active="browse" onChange={vi.fn()} activeJobs={2} />)
    expect(screen.getByRole('tab', { name: 'Jobs, 2 in progress' })).toBeInTheDocument()
  })
})
