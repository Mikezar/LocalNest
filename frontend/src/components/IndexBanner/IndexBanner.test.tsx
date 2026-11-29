import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { IndexBanner, type TrackedAdd } from './IndexBanner'
import type { Job } from '../../api/types'
import { aJob } from '../../test/fixtures'

const accepted: TrackedAdd = { name: 'Arch', jobId: 'job-1', error: null }

function renderBanner(tracked: TrackedAdd, job: Job | null) {
  const onViewJobs = vi.fn()
  const onDismiss = vi.fn()
  render(<IndexBanner tracked={tracked} job={job} onViewJobs={onViewJobs} onDismiss={onDismiss} />)
  return { onViewJobs, onDismiss, user: userEvent.setup() }
}

describe('IndexBanner', () => {
  it('shows progress while the request is being sent', () => {
    renderBanner({ name: 'Arch', jobId: null, error: null }, null)
    expect(screen.getByRole('status')).toHaveTextContent('Adding “Arch”…')
    expect(screen.queryByRole('button', { name: 'View jobs' })).not.toBeInTheDocument()
  })

  it.each([
    ['queued', 'Adding “Arch”…'],
    ['running', 'Adding “Arch”…'],
    ['completed', '“Arch” was added.'],
  ] as const)('describes a %s job', (status, message) => {
    renderBanner(accepted, aJob({ status }))
    expect(screen.getByRole('status')).toHaveTextContent(message)
  })

  it('shows why the job failed', () => {
    renderBanner(accepted, aJob({ status: 'failed', error: 'FileNotFoundError: gone' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      "Couldn't add “Arch”: FileNotFoundError: gone",
    )
  })

  it('shows why the request was rejected', () => {
    renderBanner({ name: 'Arch', jobId: null, error: 'Backend unreachable' }, null)
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't add “Arch”: Backend unreachable")
  })

  it('links to the jobs and can be dismissed', async () => {
    const { onViewJobs, onDismiss, user } = renderBanner(accepted, aJob())
    await user.click(screen.getByRole('button', { name: 'View jobs' }))
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onViewJobs).toHaveBeenCalled()
    expect(onDismiss).toHaveBeenCalled()
  })
})
