import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import App, { SIDEBAR_COLLAPSED_KEY } from './App'
import { renderWithProviders } from './test/utils'

describe('App', () => {
  it('shows the Storage heading', () => {
    renderWithProviders(<App />)
    expect(screen.getByRole('heading', { name: 'Storage', level: 1 })).toBeInTheDocument()
  })
})

describe('App sidebar', () => {
  it('remembers that the sidebar was collapsed', async () => {
    const user = userEvent.setup()
    const first = renderWithProviders(<App />)
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('true')
    first.unmount()

    renderWithProviders(<App />)
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
  })
})
