// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createActivityEndpoints } from '../modules/activity/endpoints.js'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const documentInfo = vi.hoisted(() => ({ current: {} as { id?: number | string; collectionSlug?: string } }))
vi.mock('@payloadcms/ui', () => ({ useDocumentInfo: () => documentInfo.current }))

const { PresenceIndicator } = await import('../modules/activity/PresenceIndicator.js')

const endpoints = createActivityEndpoints('activity-log', 90)
const handler = (method: string) =>
  endpoints.find((e) => e.path === '/admin-ui-pro/presence' && e.method === method)!.handler

let seq = 0
const account = (extra: Record<string, unknown> = {}) => ({
  id: ++seq + 1000,
  collection: 'users',
  email: `user${seq}@example.com`,
  role: 'admin',
  ...extra,
})

/**
 * A host whose customers share the admin collection and are kept out of the
 * panel, and whose editors may only read some documents.
 */
const payload = {
  config: { admin: { user: 'users' } },
  db: { defaultIDType: 'number' },
  collections: {
    users: { config: { access: { admin: ({ req }: any) => req.user.role !== 'customer' } } },
    posts: { config: {} },
  },
  findByID: vi.fn(async ({ id, req, overrideAccess }: any) => {
    expect(overrideAccess).toBe(false)
    return req.user.role === 'outsider' ? null : { id }
  }),
}

const call = (method: string, user: object, key: string) =>
  handler(method)({
    user,
    payload,
    json: async () => ({ key }),
    url: `http://localhost/api/admin-ui-pro/presence?key=${encodeURIComponent(key)}`,
  } as never)

const editorsOf = async (key: string): Promise<string[]> =>
  (await (await call('get', account(), key)).json()).editors.map((e: { userName: string }) => e.userName)

/** The browser's own requests, served by the real endpoints. */
function browserAs(user: object) {
  const serve = (method: string, url: string, body?: unknown) =>
    handler(method)({
      user,
      payload,
      json: async () => JSON.parse(String(body)),
      url: `http://localhost${url}`,
    } as never)
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) =>
    serve((init.method ?? 'GET').toLowerCase(), url, init.body),
  )
  vi.stubGlobal('fetch', fetchMock)
  // A beacon is always a POST: `?_method=DELETE` means nothing to Payload.
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value: (url: string, blob: Blob) => {
      void blob.text().then((body) => serve('post', url, body))
      return true
    },
  })
  return fetchMock
}

let root: Root | undefined

async function openDocument(id: number) {
  documentInfo.current = { id, collectionSlug: 'posts' }
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(createElement(PresenceIndicator)))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 20))

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('leaving a document', () => {
  it('removes the editor when the view is closed', async () => {
    const user = account()
    const fetchMock = browserAs(user)
    await openDocument(11)
    expect(await editorsOf('presence:posts:11')).toEqual([user.email])

    act(() => root!.unmount())
    root = undefined
    await flush()
    expect(await editorsOf('presence:posts:11')).toEqual([])
    const leave = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')!
    expect(leave[1]).toMatchObject({ keepalive: true })
  })

  it('removes the editor when the tab is closed', async () => {
    const user = account()
    browserAs(user)
    await openDocument(12)
    expect(await editorsOf('presence:posts:12')).toEqual([user.email])
    window.dispatchEvent(new Event('pagehide'))
    await flush()
    expect(await editorsOf('presence:posts:12')).toEqual([])
  })

  it('announces the editor again when the page comes back from the cache', async () => {
    const user = account()
    browserAs(user)
    await openDocument(13)
    window.dispatchEvent(new Event('pagehide'))
    await flush()
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await flush()
    expect(await editorsOf('presence:posts:13')).toEqual([user.email])
  })
})

describe('who learns who is editing', () => {
  const key = 'presence:posts:21'

  it('tells a customer kept out of the panel nothing', async () => {
    await call('post', account({ email: 'boss@example.com' }), key)
    const customer = account({ role: 'customer' })

    const read = await call('get', customer, key)
    expect(read.status).toBe(403)
    expect(await read.text()).not.toContain('@')
    expect((await call('post', customer, key)).status).toBe(403)
    expect(await editorsOf(key)).toEqual(['boss@example.com'])
  })

  it('tells an account that cannot read the document nothing', async () => {
    const outsider = account({ role: 'outsider' })
    const read = await call('get', outsider, key)
    expect(read.status).toBe(403)
    expect(await read.text()).not.toContain('@')
    expect((await call('post', outsider, key)).status).toBe(403)
  })

  it('refuses a key naming a collection that does not exist', async () => {
    expect((await call('get', account(), 'presence:nothing:1')).status).toBe(403)
    expect((await call('get', account(), 'presence:constructor:1')).status).toBe(403)
  })

  it('shows a name rather than an e-mail address when the account has one', async () => {
    await call('post', account({ name: 'Camille' }), 'presence:posts:22')
    expect(await editorsOf('presence:posts:22')).toEqual(['Camille'])
  })
})
