import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { RefreshButton } from './RefreshButton'

describe('RefreshButton', () => {
  it('shows that it is refreshing until the reload is done', async () => {
    let finish!: () => void
    const onRefresh = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const user = userEvent.setup()
    render(<RefreshButton onRefresh={onRefresh} />)

    await user.click(screen.getByRole('button', { name: 'Refresh' }))

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled()
    finish()
    expect(await screen.findByRole('button', { name: 'Refresh' }, { timeout: 2000 })).toBeEnabled()
  })

  it('stays visibly busy for a moment even when the reload is instant', async () => {
    const user = userEvent.setup()
    render(<RefreshButton onRefresh={() => Promise.resolve()} />)

    await user.click(screen.getByRole('button', { name: 'Refresh' }))

    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Refresh' }, { timeout: 2000 })).toBeEnabled()
  })
})
