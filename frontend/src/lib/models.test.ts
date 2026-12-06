import { describe, expect, it } from 'vitest'

import { formatCount, formatLicense, formatParameters, modelLanguages } from './models'

describe('modelLanguages', () => {
  it('names a few languages', () => {
    expect(modelLanguages(['en'])).toBe('English')
    expect(modelLanguages(['en', 'nl'])).toBe('English, Dutch')
  })

  it('summarises multilingual models', () => {
    expect(modelLanguages(['multilingual', 'af', 'am', 'ar'])).toBe('Multilingual (3 languages)')
    expect(modelLanguages(['en', 'nl', 'ru', 'de', 'fr'])).toBe('Multilingual (5 languages)')
    expect(modelLanguages(['multilingual'])).toBe('Multilingual')
  })

  it('says when languages are unknown', () => {
    expect(modelLanguages([])).toBe('Unknown')
  })
})

describe('formatCount', () => {
  it('shortens large numbers', () => {
    expect(formatCount(950)).toBe('950')
    expect(formatCount(1_234_567)).toBe('1.2M')
  })
})

describe('formatParameters', () => {
  it('shortens the count, or null when unknown', () => {
    expect(formatParameters(117_654_272)).toBe('117.7M')
    expect(formatParameters(1_500_000_000)).toBe('1.5B')
    expect(formatParameters(null)).toBeNull()
  })
})

describe('formatLicense', () => {
  it('names known licences and keeps unknown ids', () => {
    expect(formatLicense('apache-2.0')).toBe('Apache 2.0')
    expect(formatLicense('mit')).toBe('MIT')
    expect(formatLicense('other')).toBe('other')
  })
})
