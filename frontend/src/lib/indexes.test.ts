import { describe, expect, it } from 'vitest'

import { chunkSizesFor, findModel, languagesLabel, suggestedName } from './indexes'
import { miniLm } from '../test/fixtures'

describe('languagesLabel', () => {
  it('names known languages and upper-cases unknown codes', () => {
    expect(languagesLabel(['en', 'nl', 'de'])).toBe('English, Dutch, DE')
  })
})

describe('findModel', () => {
  it('finds a model by id, or null', () => {
    expect(findModel([miniLm], miniLm.id)).toBe(miniLm)
    expect(findModel([miniLm], 'gone')).toBeNull()
    expect(findModel(undefined, miniLm.id)).toBeNull()
  })
})

describe('suggestedName', () => {
  it('combines the model and chunk size', () => {
    expect(suggestedName(miniLm, 128)).toBe('all-MiniLM-L6-v2 · 128')
    expect(suggestedName(null, 128)).toBe('')
  })
})

describe('chunkSizesFor', () => {
  it('offers the fixed sizes up to the model limit', () => {
    expect(chunkSizesFor(miniLm)).toEqual([64, 128, 256])
    expect(chunkSizesFor({ ...miniLm, max_tokens: 512 })).toEqual([64, 128, 256, 512])
  })

  it('offers nothing without a model or for a model below the smallest size', () => {
    expect(chunkSizesFor(null)).toEqual([])
    expect(chunkSizesFor({ ...miniLm, max_tokens: 32 })).toEqual([])
  })
})
