import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AddFolderDialog } from './AddFolderDialog'

const folder = { name: 'Architecture', path: 'C:/Docs/Architecture' }

function renderDialog(props: Partial<Parameters<typeof AddFolderDialog>[0]> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <AddFolderDialog
      folder={folder}
      documentCount={12}
      alreadyAdded={0}
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />,
  )
  return { onConfirm, onCancel, user: userEvent.setup() }
}

describe('AddFolderDialog', () => {
  it('renders nothing when closed', () => {
    renderDialog({ folder: null })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('summarises what will be added', () => {
    renderDialog()
    const dialog = screen.getByRole('dialog', { name: 'Add folder' })
    expect(dialog).toHaveTextContent('Architecture')
    expect(dialog).toHaveTextContent('12 documents found')
    expect(dialog).toHaveTextContent('Includes all subfolders')
    expect(dialog).toHaveTextContent('Symbolic links and junctions are skipped')
  })

  it('uses singular wording for one document', () => {
    renderDialog({ documentCount: 1 })
    expect(screen.getByRole('button', { name: 'Add 1 document' })).toBeInTheDocument()
  })

  it('focuses the main action and confirms', async () => {
    const { onConfirm, user } = renderDialog()
    const add = screen.getByRole('button', { name: 'Add 12 documents' })
    expect(add).toHaveFocus()
    await user.click(add)
    expect(onConfirm).toHaveBeenCalled()
  })

  it.each([
    [
      'the Cancel button',
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole('button', { name: 'Cancel' }))
      },
    ],
    [
      'Escape',
      async (user: ReturnType<typeof userEvent.setup>) => {
        await user.keyboard('{Escape}')
      },
    ],
  ])('cancels with %s', async (_, act) => {
    const { onCancel, onConfirm, user } = renderDialog()
    await act(user)
    expect(onCancel).toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('keeps Tab inside the dialog', async () => {
    const { user } = renderDialog()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Add 12 documents' })).toHaveFocus()
  })

  it('skips files that are already added and only offers the rest', () => {
    renderDialog({ documentCount: 12, alreadyAdded: 3 })
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('12 documents found')
    expect(dialog).toHaveTextContent('3 documents already added, these are skipped')
    expect(screen.getByRole('button', { name: 'Add 9 documents' })).toBeInTheDocument()
  })

  it('does not mention skipped files when none are added yet', () => {
    renderDialog()
    expect(screen.getByRole('dialog')).not.toHaveTextContent('already added')
  })
})
