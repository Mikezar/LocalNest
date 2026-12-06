import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ConfirmDialog } from './ConfirmDialog'

function renderDialog(props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <ConfirmDialog
      open
      title="Remove model?"
      confirmLabel="Remove model"
      busyLabel="Removing…"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    >
      <p>It will no longer be offered.</p>
    </ConfirmDialog>,
  )
  return { user: userEvent.setup(), onConfirm, onCancel }
}

describe('ConfirmDialog', () => {
  it('renders nothing when closed', () => {
    renderDialog({ open: false })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('names the action, explains it and starts on Cancel', () => {
    renderDialog()
    const dialog = screen.getByRole('alertdialog', { name: 'Remove model?' })
    expect(dialog).toHaveAccessibleDescription('It will no longer be offered.')
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('confirms and cancels', async () => {
    const { user, onConfirm, onCancel } = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Remove model' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.keyboard('{Escape}')
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('locks while the action runs', async () => {
    const { user, onCancel } = renderDialog({ busy: true })
    expect(screen.getByRole('button', { name: 'Removing…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('shows an error', () => {
    renderDialog({ error: 'Model is used by 1 index.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Model is used by 1 index.')
  })
})
