import { describe, expect, it } from 'vitest'

import { sanitizeHtml } from './docx'

describe('sanitizeHtml', () => {
  it('keeps the document markup', () => {
    const html = '<h1>Title</h1><p>Text with <strong>bold</strong>.</p><ul><li>One</li></ul>'
    expect(sanitizeHtml(html)).toBe(html)
  })

  it('drops scripts and handlers', () => {
    expect(sanitizeHtml('<p onclick="x()">Hi</p><script>x()</script>')).toBe('<p>Hi</p>')
  })

  it('keeps web links, opened in a new tab, and disarms the rest', () => {
    expect(sanitizeHtml('<a href="https://example.com">Site</a>')).toBe(
      '<a href="https://example.com" target="_blank" rel="noreferrer">Site</a>',
    )
    expect(sanitizeHtml('<a href="javascript:alert(1)">Run</a>')).toBe(
      '<a rel="noreferrer">Run</a>',
    )
  })
})
