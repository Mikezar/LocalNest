import { describe, expect, it } from 'vitest'

import { countInside, findDocument, indexByPath, locationOf } from './documents'
import { aDocument } from '../test/fixtures'

const a = aDocument({ id: 'a', path_key: 'c:/docs/knowledge/arch/a.pdf' })
const b = aDocument({ id: 'b', path_key: 'c:/docs/knowledge/arch/dist/s.md' })
const c = aDocument({ id: 'c', path_key: 'c:/docs/knowledge/archive/old.txt' })
const index = indexByPath([a, b, c])

describe('findDocument', () => {
  it('matches a tree path to the backend path key, ignoring case and separators', () => {
    expect(findDocument(index, 'C:/Docs/Knowledge/Arch/a.pdf')).toBe(a)
    expect(findDocument(index, 'C:\\Docs\\Knowledge\\Arch\\a.pdf')).toBe(a)
  })

  it('is null for a file that was never added', () => {
    expect(findDocument(index, 'C:/Docs/Knowledge/Arch/new.pdf')).toBeNull()
  })
})

describe('countInside', () => {
  it('counts documents in the folder and all its subfolders', () => {
    expect(countInside(index, 'C:/Docs/Knowledge/Arch')).toBe(2)
    expect(countInside(index, 'C:/Docs/Knowledge')).toBe(3)
  })

  it('does not count a sibling whose name starts the same', () => {
    expect(countInside(index, 'C:/Docs/Knowledge/Archive')).toBe(1)
  })

  it('is zero for an unrelated folder', () => {
    expect(countInside(index, 'D:/Other')).toBe(0)
  })
})

describe('locationOf', () => {
  it.each([
    ['C:\\Docs\\Arch\\a.pdf', 'C:\\Docs\\Arch'],
    ['C:/Docs/a.pdf', 'C:/Docs'],
    ['a.pdf', 'a.pdf'],
  ])('%s → %s', (path, expected) => {
    expect(locationOf(path)).toBe(expected)
  })
})
