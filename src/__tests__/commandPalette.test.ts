// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CommandPalette } from '../modules/quick-actions/CommandPalette.js'
import { KeyboardShortcuts } from '../modules/quick-actions/KeyboardShortcuts.js'
import { invalidateSettingsCache } from '../utils/settingsCache.js'
import { invalidateCollectionsCache } from '../utils/collectionsCache.js'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let requested: string[]

beforeEach(() => {
  requested = []
  invalidateSettingsCache()
  invalidateCollectionsCache()
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)))

async function mount(
  commandPalette: Record<string, unknown> | null,
  search?: object,
  slugs: string[] = ['a', 'b', 'c', 'd'],
) {
  vi.stubGlobal('fetch', async (url: string) => {
    requested.push(url)
    const body = url.startsWith('/api/globals/')
      ? commandPalette && { commandPalette }
      : url === '/api/admin-ui-pro/collections'
        ? { collections: slugs.map((slug) => ({ slug, label: slug.toUpperCase() })), globals: [] }
        : url.startsWith('/api/admin-ui-pro/search')
          ? search
          : { docs: Array.from({ length: 5 }, (_, i) => ({ id: i, title: `Doc ${url[5]}${i}` })) }
    return { ok: body !== null, json: async () => body }
  })
  Element.prototype.scrollIntoView = () => {}
  // Payload renders `afterNavLinks` inside the sidebar, inert and transparent while closed
  const host = document.body.appendChild(document.createElement('div'))
  host.setAttribute('inert', '')
  root = createRoot(host)
  await act(async () =>
    root!.render(
      createElement(
        'div',
        null,
        createElement(KeyboardShortcuts, null, null),
        createElement(CommandPalette, {}),
      ),
    ),
  )
  await settle()
}

async function press(key: string) {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: true, bubbles: true, cancelable: true }))
  })
}

const palette = () => document.querySelector('.aup-palette-dialog')
const recent = () => [...document.querySelectorAll('.aup-palette-item')].filter((a) => a.textContent!.includes('Doc '))
const docFetches = () => requested.filter((url) => url.includes('sort=-updatedAt'))

describe('command palette shortcut', () => {
  it('is the one chosen in the settings, before the palette was ever opened', async () => {
    await mount({ shortcut: 'mod+p' })
    await press('k')
    expect(palette()).toBeNull()
    await press('p')
    expect(palette()).not.toBeNull()
  })

  it('does not also open the shortcuts help when it is ⌘/', async () => {
    await mount({ shortcut: 'mod+/' })
    await press('/')
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(palette()).not.toBeNull()
  })

  it('is the one the shortcuts help lists', async () => {
    await mount({ shortcut: 'mod+p' })
    await press('/')
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('⌘P')
  })

  it('stays ⌘K when the settings cannot be read', async () => {
    await mount(null)
    await press('k')
    expect(palette()).not.toBeNull()
  })
})

describe('closed sidebar', () => {
  it.each([
    ['palette', 'k'],
    ['shortcuts help', '/'],
  ])('does not keep the %s inside it', async (_label, key) => {
    await mount({})
    await press(key)
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.closest('[inert]')).toBeNull()
  })
})

describe('recent documents', () => {
  it('shows none, and fetches none, when set to 0', async () => {
    await mount({ recentDocsCount: 0 })
    await press('k')
    expect(docFetches()).toHaveLength(0)
    expect(recent()).toHaveLength(0)
  })

  it.each([2, 6])('shows as many as configured: %i', async (count) => {
    await mount({ recentDocsCount: count })
    await press('k')
    expect(recent()).toHaveLength(count)
  })

  it.each([2, 20])('lists them on opening even with many collections: %i', async (count) => {
    await mount({ recentDocsCount: count }, undefined, 'abcdefghijkl'.split(''))
    await press('k')
    expect(recent()).toHaveLength(count)
    // The rest of the list stays capped
    expect(document.querySelectorAll('.aup-palette-item')).toHaveLength(20 + count)
  })

  it('fetches once, with the configured count', async () => {
    await mount({ recentDocsCount: 20 })
    expect(docFetches()).toHaveLength(4)
    expect(docFetches().every((url) => url.includes('limit=5&'))).toBe(true)
  })

  it('uses 10 while the settings hold no value', async () => {
    await mount({ recentDocsCount: null })
    await press('k')
    expect(recent()).toHaveLength(10)
  })
})

describe('search notice', () => {
  async function type(value: string) {
    const input = palette()!.querySelector('input')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 350)))
  }

  it('says when only some collections were searched', async () => {
    await mount({}, { results: [], searched: 5, total: 8 })
    await press('k')
    await type('Bonjour')
    expect(palette()!.textContent).toContain('5 of 8')
    await type('ab')
    expect(palette()!.textContent).not.toContain('5 of 8')
  })

  it('says nothing when all of them were', async () => {
    await mount({}, { results: [], searched: 3, total: 3 })
    await press('k')
    await type('Bonjour')
    expect(palette()!.textContent).not.toContain('3 of 3')
  })
})
