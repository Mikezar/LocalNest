const SAFE_LINK = /^(https?:|mailto:|#)/i

/**
 * Keeps the rendered Word file to markup the preview can trust: no scripts, no handlers,
 * links only to the web, mail or within the page. Files are the user's own, but a document
 * from elsewhere must not get to run code inside the app.
 */
export function sanitizeHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  for (const element of parsed.body.querySelectorAll('script, style, iframe, object, embed')) {
    element.remove()
  }
  for (const element of parsed.body.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      if (attribute.name.startsWith('on')) element.removeAttribute(attribute.name)
    }
    if (element instanceof HTMLAnchorElement) {
      if (SAFE_LINK.test(element.getAttribute('href') ?? '')) {
        element.setAttribute('target', '_blank')
      } else {
        element.removeAttribute('href')
      }
      element.setAttribute('rel', 'noreferrer')
    }
  }
  return parsed.body.innerHTML
}

/** Renders a Word file to HTML in the browser. The library loads on first use; it is large. */
export async function docxToHtml(bytes: ArrayBuffer): Promise<string> {
  const { default: mammoth } = await import('mammoth')
  const result = await mammoth.convertToHtml({ arrayBuffer: bytes })
  return sanitizeHtml(result.value)
}
