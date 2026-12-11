import { describe, expect, it } from 'vitest'
import { sanitizeCSS } from '../modules/branding/LoginBackground.js'
import { selectOf } from '../modules/list-views/listQuery.js'

describe('sanitizeCSS', () => {
  it('leaves nothing it removes, even once the surroundings are joined', () => {
    const forbidden = /<\/?(?:script|style)|@import|javascript\s*:|expression\s*\(|;/i
    for (const value of [
      '<scr<scriptipt',
      '</st</styleyle>',
      '@im@importport url(x)',
      '</sty;le>',
      '@im;port url(x)',
      'javajavascript:script:x',
    ]) {
      expect(sanitizeCSS(value), value).not.toMatch(forbidden)
    }
  })

  it('keeps no opening angle bracket, whatever follows it', () => {
    for (const value of ['a<b', '</ style>', '<!--x', '<<img']) {
      expect(sanitizeCSS(value), value).not.toContain('<')
    }
  })
})

describe('selectOf', () => {
  it('nests dotted paths and keeps a whole group selected', () => {
    expect(selectOf(['title', 'meta.date', 'meta.author.name'])).toEqual({
      title: true,
      meta: { date: true, author: { name: true } },
    })
    expect(selectOf(['meta', 'meta.date'])).toEqual({ meta: true })
    expect(selectOf(['meta.date', 'meta'])).toEqual({ meta: true })
  })

  it('never writes outside the object it returns', () => {
    const select = selectOf(['__proto__.polluted', 'constructor.prototype.polluted'])

    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(select)).toEqual(['__proto__', 'constructor'])
  })
})
