// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createActivityEndpoints } from '../modules/activity/endpoints.js'
import { activityModule } from '../modules/activity/plugin.js'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const documentInfo = vi.hoisted(() => ({ current: {} as { id?: number | string; collectionSlug?: string } }))
vi.mock('@payloadcms/ui', () => ({ useDocumentInfo: () => documentInfo.current }))

const { DocumentTimeline } = await import('../modules/activity/DocumentTimeline.js')

type Row = Record<string, unknown> & { collection: string; docId: string; timestamp: string }

/** The real endpoint, over an in-memory journal that honours where / sort / limit. */
function serve(rows: Row[]) {
  const endpoint = createActivityEndpoints('activity-log', 90).find(
    (e) => e.path === '/admin-ui-pro/activity' && e.method === 'get',
  )!
  const payload = {
    config: { admin: { user: 'users' } },
    find: async ({ where, limit }: { where: Record<string, { equals: string }>; limit: number }) => {
      const docs = rows
        .filter((row) => Object.entries(where).every(([field, c]) => row[field] === c.equals))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, limit)
      return { docs, totalDocs: docs.length, page: 1, totalPages: 1 }
    },
  }
  const fetchMock = vi.fn(async (url: string) =>
    endpoint.handler({
      user: { id: 1, collection: 'users', role: 'admin' },
      payload,
      url: `http://localhost${url}`,
    } as never),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const row = (docId: string, minute: number, userName: string, collection = 'pages'): Row => ({
  id: `${collection}-${docId}-${minute}`,
  collection,
  docId,
  userName,
  action: 'update',
  changedFields: [],
  timestamp: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
})

let root: Root | undefined

async function open(id: number | string | undefined) {
  documentInfo.current = { id, collectionSlug: 'pages' }
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(createElement(DocumentTimeline)))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
  const header = host.querySelector('button')
  if (header) await act(async () => header.click())
  return host
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('document history', () => {
  const old = 'f3b2c1d0-9a8b-4c7d-8e6f-1a2b3c4d5e6f'
  const rows = [
    row(old, 0, 'author@example.com'),
    row(old, 1, 'other-collection@example.com', 'posts'),
    ...Array.from({ length: 25 }, (_, i) => row(`other-${i}`, 10 + i, 'someone@example.com')),
  ]

  it('shows the history of an old document with a text id, past 20 newer writes', async () => {
    serve(rows)
    const host = await open(old)
    expect(host.textContent).toContain('author@example.com')
    expect(host.textContent).not.toContain('someone@example.com')
    expect(host.textContent).not.toContain('other-collection@example.com')
  })

  it('works with a numeric id', async () => {
    serve([row('7', 0, 'numeric@example.com')])
    expect((await open(7)).textContent).toContain('numeric@example.com')
  })

  it('asks for nothing on a document not created yet', async () => {
    const fetchMock = serve(rows)
    const host = await open(undefined)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(host.textContent).toBe('')
  })
})

describe('versions', () => {
  it('are left to the native Versions tab', () => {
    const config = activityModule({}, {})({
      collections: [{ slug: 'posts', versions: { drafts: true }, fields: [] }],
    } as never)
    const posts = config.collections!.find((c) => c.slug === 'posts')!
    const slot = (posts.admin!.components as any).edit.beforeDocumentControls as string[]
    expect(slot.filter((path) => path.includes('Version'))).toEqual([])
  })
})
