import { describe, expect, it } from 'vitest'

import {
  baseName,
  coverageFor,
  formatDuration,
  isActive,
  isSameOrInside,
  isSyncing,
  jobPath,
} from './jobs'
import { aJob } from '../test/fixtures'

describe('isActive', () => {
  it.each([
    ['queued', true],
    ['running', true],
    ['completed', false],
    ['failed', false],
  ] as const)('%s → %s', (status, expected) => {
    expect(isActive({ status })).toBe(expected)
  })
})

describe('jobPath', () => {
  it('reads the path from the payload', () => {
    expect(jobPath(aJob({ payload: { path: 'C:\\A' } }))).toBe('C:\\A')
  })

  it.each([{}, { path: '' }, { path: 42 }])('is null for payload %j', (payload) => {
    expect(jobPath(aJob({ payload }))).toBeNull()
  })
})

describe('baseName', () => {
  it.each([
    ['C:\\Docs\\Notes.txt', 'Notes.txt'],
    ['C:/Docs/Arch/', 'Arch'],
    ['C:\\', 'C:'],
    ['/home/me/a.md', 'a.md'],
  ])('%s → %s', (path, expected) => {
    expect(baseName(path)).toBe(expected)
  })
})

describe('isSameOrInside', () => {
  it('ignores separators and case, like Windows', () => {
    expect(isSameOrInside('C:/Docs/Arch', 'c:\\docs\\arch')).toBe(true)
    expect(isSameOrInside('C:/Docs/Arch/a.pdf', 'C:\\Docs')).toBe(true)
  })

  it('does not treat a name prefix as a parent folder', () => {
    expect(isSameOrInside('C:/Docs/Archive', 'C:\\Docs\\Arch')).toBe(false)
  })

  it('handles a whole drive', () => {
    expect(isSameOrInside('C:/Docs/a.pdf', 'C:\\')).toBe(true)
  })
})

describe('coverageFor', () => {
  const folderJob = aJob({ id: 'folder', payload: { path: 'C:\\Docs\\Knowledge' } })
  const fileJob = aJob({
    id: 'file',
    payload: { path: 'C:\\Docs\\Knowledge\\Arch\\a.pdf' },
    created_at: '2026-11-29T11:00:00+00:00',
  })

  it('is null when no job touched the path', () => {
    expect(coverageFor([folderJob], 'D:/Other/x.pdf')).toBeNull()
  })

  it('finds a job for the exact path', () => {
    expect(coverageFor([fileJob], 'C:/Docs/Knowledge/Arch/a.pdf')).toEqual({
      job: fileJob,
      direct: true,
    })
  })

  it('finds a job for a folder containing the path', () => {
    expect(coverageFor([folderJob], 'C:/Docs/Knowledge/Arch/b.md')).toEqual({
      job: folderJob,
      direct: false,
    })
  })

  it('picks the newest matching job', () => {
    expect(coverageFor([folderJob, fileJob], 'C:/Docs/Knowledge/Arch/a.pdf')?.job).toBe(fileJob)
  })

  it('ignores jobs that are not add (scan) jobs', () => {
    const indexJob = aJob({ kind: 'index', payload: { path: 'C:\\Docs\\Knowledge' } })
    expect(coverageFor([indexJob], 'C:/Docs/Knowledge')).toBeNull()
  })
})

describe('formatDuration', () => {
  const at = (seconds: number) => new Date(Date.UTC(2026, 10, 29, 10, 0, seconds)).toISOString()

  it('is null until the job has finished', () => {
    expect(formatDuration({ started_at: at(0), finished_at: null })).toBeNull()
    expect(formatDuration({ started_at: null, finished_at: null })).toBeNull()
  })

  it.each([
    [0, '< 1 s'],
    [3, '3 s'],
    [60, '1 min'],
    [125, '2 min 5 s'],
  ])('%i seconds → %s', (seconds, expected) => {
    expect(formatDuration({ started_at: at(0), finished_at: at(seconds) })).toBe(expected)
  })
})

describe('isSyncing', () => {
  it('is true only while a sync job is queued or running', () => {
    expect(isSyncing(undefined)).toBe(false)
    expect(isSyncing([aJob({ kind: 'sync', status: 'completed' })])).toBe(false)
    expect(isSyncing([aJob({ kind: 'scan', status: 'running' })])).toBe(false)
    expect(isSyncing([aJob({ kind: 'sync', status: 'queued' })])).toBe(true)
    expect(isSyncing([aJob({ kind: 'sync', status: 'running' })])).toBe(true)
  })
})
