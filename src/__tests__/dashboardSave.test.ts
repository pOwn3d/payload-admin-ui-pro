// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createDashboardEndpoints } from '../modules/dashboard/endpoints.js'
import { DashboardClient } from '../modules/dashboard/DashboardClient.js'
import { registerWidget } from '../modules/dashboard/widgetRegistry.js'
import type { WidgetInstance } from '../modules/dashboard/types.js'

/**
 * The real dashboard against the real save endpoint: what the screen lets the
 * user build must be what the server stores, and a refusal must be visible.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const endpoints = createDashboardEndpoints('dashboard-preferences')
const handler = (method: string) =>
  endpoints.find((e) => e.path === '/admin-ui-pro/dashboard' && e.method === method)!.handler

let stored: WidgetInstance[] | undefined
let outage: 'none' | 'http' | 'network'
let root: Root
let host: HTMLElement

const payload = {
  config: { admin: { user: 'users' } },
  find: async () => ({ docs: stored ? [{ id: 1, layout: { widgets: stored, version: 1 } }] : [] }),
  create: async ({ data }: { data: { layout: { widgets: WidgetInstance[] } } }) => {
    stored = data.layout.widgets
  },
  update: async ({ data }: { data: { layout: { widgets: WidgetInstance[] } } }) => {
    stored = data.layout.widgets
  },
  delete: async () => {
    stored = undefined
  },
}

const request = (method: string, body?: string) =>
  handler(method)({
    user: { id: 1, collection: 'users' },
    payload,
    headers: new Headers(),
    ...(body === undefined ? {} : { text: async () => body }),
  } as never)

beforeEach(() => {
  vi.useFakeTimers()
  stored = [{ id: 'notes-1', widget: 'notes', x: 0, y: 0, w: 6, h: 2 }]
  outage = 'none'
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    if (url !== '/api/admin-ui-pro/dashboard') return Response.json({})
    const method = (init?.method ?? 'GET').toLowerCase()
    if (method !== 'get' && outage === 'network') throw new TypeError('Failed to fetch')
    if (method !== 'get' && outage === 'http') return Response.json({ error: 'Failed to save preferences' }, { status: 500 })
    return request(method, init?.body)
  }))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  delete window.__aupWidgets
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(600) })

async function open() {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(createElement(DashboardClient)))
  await settle()
  await click('Customize')
}

async function click(label: string) {
  const button = [...host.querySelectorAll('button')].find(
    (b) => b.textContent!.includes(label) || b.getAttribute('aria-label') === label,
  )
  if (!button) throw new Error(`no button "${label}"`)
  await act(async () => button.click())
}

/** Drag the bottom-right handle down by `rows` grid rows. */
async function stretch(rows: number) {
  const handle = host.querySelector('[aria-label="Resize widget"]')!
  await act(async () => {
    handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 0, clientY: 0 }))
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 0, clientY: rows * 106 }))
    document.dispatchEvent(new MouseEvent('mouseup'))
  })
  await settle()
}

const alert = () => host.querySelector('[role="alert"]')?.textContent ?? ''

describe('dashboard layout bounds', () => {
  it('saves a widget stretched as tall as the screen allows', async () => {
    await open()
    await stretch(20)

    expect(stored![0]!.h).toBe(8)
    expect(alert()).toBe('')
  })

  it('saves a custom widget whose declared size exceeds the grid, at the grid bounds', async () => {
    registerWidget({ id: 'tall', name: 'Tall', icon: 'T', component: () => null, defaultSize: { w: 20, h: 12 } })
    await open()
    await click('+ T Tall')
    await settle()

    expect(stored![1]).toMatchObject({ widget: 'tall', w: 12, h: 8 })
  })

  it('accepts a full dashboard of the tallest widgets', async () => {
    const widgets = Array.from({ length: 20 }, (_, i) => ({ id: `n-${i}`, widget: 'notes', x: 0, y: i * 8, w: 12, h: 8 }))

    const res = await request('patch', JSON.stringify({ layout: { widgets, version: 1 } }))

    expect(res.status).toBe(200)
  })

  it('refuses a layout heavier than the size limit', async () => {
    const widgets = [{ id: 'notes-1', widget: 'notes', x: 0, y: 0, w: 6, h: 2, junk: 'x'.repeat(60_000) }]

    const res = await request('patch', JSON.stringify({ layout: { widgets, version: 1 } }))

    expect(res.status).toBe(400)
    expect(stored![0]).not.toHaveProperty('junk')
  })
})

describe('dashboard save failures', () => {
  it('shows a refused save with the reason, and clears it once a save passes', async () => {
    stored = Array.from({ length: 20 }, (_, i) => ({ id: `notes-${i}`, widget: 'notes', x: 0, y: i, w: 6, h: 1 }))
    await open()
    await click('+ Notes')
    await settle()

    expect(alert()).toContain('not saved')
    expect(alert()).toContain('Too many widgets')

    await click('Remove')
    await settle()
    expect(alert()).toBe('')
  })

  it.each(['http', 'network'] as const)('shows a save lost to a %s failure', async (kind) => {
    await open()
    outage = kind
    await stretch(2)

    expect(alert()).toContain('not saved')
  })

  it('does not let a slow, older failure speak over a newer save', async () => {
    await open()
    const send = fetch
    let failLate!: () => void
    vi.stubGlobal('fetch', () => new Promise((_resolve, reject) => { failLate = () => reject(new TypeError('late')) }))
    await stretch(1)
    vi.stubGlobal('fetch', send)
    await stretch(3)
    await act(async () => failLate())

    expect(alert()).toBe('')
  })

  it('shows a failed reset and keeps the button to try again', async () => {
    await open()
    outage = 'http'
    await click('Reset')
    await settle()

    expect(alert()).toContain('not saved')
    outage = 'none'
    await click('Reset')
    await settle()
    expect(alert()).toBe('')
    expect(stored).toBeUndefined()
  })
})
