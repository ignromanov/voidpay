import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FAQ_ITEMS } from '../../constants/faq'
import { LandingContent } from '../LandingContent'

function serverText(): string {
  const doc = new DOMParser().parseFromString(renderToString(<LandingContent />), 'text/html')
  return doc.body.textContent ?? ''
}

describe('LandingContent server HTML', () => {
  it.each([
    'Create Crypto Invoices in 3 Steps',
    'Crypto Invoice Tools Compared',
    'See Real Invoices',
    'Frequently Asked Questions',
  ])('contains the "%s" section', (heading) => {
    expect(serverText()).toContain(heading)
  })

  it('contains a heading for every section after the hero', () => {
    const doc = new DOMParser().parseFromString(renderToString(<LandingContent />), 'text/html')
    expect(doc.querySelectorAll('h2').length).toBeGreaterThanOrEqual(8)
  })

  it('contains every question and answer of the FAQ schema', () => {
    const text = serverText()
    expect(FAQ_ITEMS).toHaveLength(12)
    for (const { question, answer } of FAQ_ITEMS) {
      expect(text).toContain(question)
      expect(text).toContain(answer)
    }
  })
})
