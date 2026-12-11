// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Config } from 'payload'
import { listViewsModule } from '../modules/list-views/plugin.js'

/**
 * The alternative views as Payload mounts them: through the wrapper, with the
 * list's own query, against a server that really filters, sorts and paginates.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type Doc = Record<string, any>

const list = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))
vi.mock('@payloadcms/ui', () => ({
  useListQuery: () => ({ query: list.query }),
  useConfig: () => ({
    getEntityConfig: () => ({ slug: 'events', admin: { useAsTitle: 'title' }, timestamps: true }),
  }),
}))

const { CustomListViewWrapper, registerListViewConfig } = await import(
  '../modules/list-views/CustomListViewWrapper.js'
)

const at = (month: number, day: number) => new Date(2026, month, day, 12).toISOString()

let docs: Doc[]
let requests: URL[]

function toObject(params: URLSearchParams): Doc {
  const out: Doc = {}
  for (const [key, value] of params) {
    const path = key.split(/[[\]]+/).filter(Boolean)
    let node = out
    path.slice(0, -1).forEach((part) => (node = node[part] ??= {}))
    node[path.at(-1)!] = value
  }
  return out
}

function matches(doc: Doc, where: Doc = {}): boolean {
  return Object.entries(where).every(([key, condition]: [string, any]) => {
    if (key === 'and') return Object.values(condition).every((w: any) => matches(doc, w))
    if (key === 'or') return Object.values(condition).some((w: any) => matches(doc, w))
    return Object.entries(condition).every(([op, expected]: [string, any]) => {
      const value = doc[key]
      const has = value !== undefined && value !== null
      if (op === 'equals') return String(value) === expected
      if (op === 'like') return String(value ?? '').toLowerCase().includes(expected.toLowerCase())
      if (op === 'exists') return has === (expected === 'true')
      if (op === 'not_in') return !String(expected).split(',').concat(Object.values(expected as object)).includes(value)
      if (op === 'greater_than_equal') return has && value >= expected
      if (op === 'less_than') return has && value < expected
      throw new Error(`unknown operator ${op}`)
    })
  })
}

function server(url: string) {
  const parsed = new URL(url, 'http://localhost')
  if (parsed.pathname !== '/api/events') return new Response('{}')
  requests.push(parsed)
  const query = toObject(parsed.searchParams)
  const found = docs.filter((doc) => matches(doc, query.where))
  const limit = Number(query.limit)
  const page = Number(query.page ?? 1)
  return new Response(
    JSON.stringify({
      docs: found.slice((page - 1) * limit, page * limit),
      totalDocs: found.length,
      hasNextPage: page * limit < found.length,
    }),
  )
}

const FIELDS = [
  { name: 'title', type: 'text' },
  { name: 'status', type: 'select', options: ['todo', { label: 'In progress', value: 'doing' }, 'done'] },
  { name: 'eventDate', type: 'date' },
]

let root: Root
let container: HTMLElement

async function settle() {
  for (let i = 0; i < 5; i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
}

async function open(mode: 'cards' | 'gallery' | 'kanban' | 'calendar') {
  const config = listViewsModule(
    {
      collections: {
        events: {
          views: ['table', mode],
          defaultView: mode,
          kanbanConfig: { statusField: 'status' },
        },
      },
    },
    {},
  )({ collections: [{ slug: 'events', fields: FIELDS }] } as unknown as Config)
  registerListViewConfig('events', config.collections![0].admin!.custom!.listViews as never)
  await render()
}

async function render() {
  await act(async () => root.render(createElement(CustomListViewWrapper)))
  await settle()
}

async function click(el: Element) {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await settle()
}

const columns = () => [...container.querySelectorAll('.aup-kanban-column')]
const button = (name: RegExp, scope: ParentNode = container) =>
  [...scope.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  history.pushState({}, '', '/admin/collections/events')
  list.query = {}
  requests = []
  docs = Array.from({ length: 50 }, (_, i) => ({
    id: String(i + 1),
    // The trailing ";" keeps "E1;" from matching inside "E10;".
    title: `E${i + 1};`,
    status: i < 30 ? 'todo' : i < 45 ? 'doing' : 'done',
    eventDate: i < 30 ? at(11, (i % 5) + 1) : at(12, (i % 7) + 1),
    createdAt: at(10, 1),
    updatedAt: at(10, 1),
  }))
  vi.stubGlobal('fetch', vi.fn(async (url: string) => server(url)))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const shown = () => docs.filter((d) => container.textContent!.includes(d.title)).length

describe('kanban with 50 documents', () => {
  it('draws a column per option of the field, each with its own total', async () => {
    docs = docs.filter((d) => d.status !== 'done')
    await open('kanban')
    expect(columns().map((c) => c.firstElementChild!.textContent)).toEqual(['Todo30', 'Doing15', 'Done0'])
  })

  it('reaches every document', async () => {
    await open('kanban')
    expect(shown()).toBeLessThan(50)
    for (let more; (more = button(/load more/i)); ) await click(more)
    expect(shown()).toBe(50)
  })

  it('keeps showing documents whose status is empty or no longer an option', async () => {
    docs[0]!.status = null
    docs[1]!.status = 'legacy'
    await open('kanban')
    const heads = columns().map((c) => c.firstElementChild!.textContent)
    expect(heads).toContain('Unknown1')
    expect(heads).toContain('Legacy1')
  })
})

describe('calendar with 50 documents', () => {
  it('loads the month on screen and reaches every one of its documents', async () => {
    await open('calendar')
    for (let more; (more = button(/^\+\d+$/)); ) await click(more)
    expect(shown()).toBe(30)

    await click(container.querySelector('[title="Next month"]')!)
    for (let more; (more = button(/^\+\d+$/)); ) await click(more)
    expect(shown()).toBe(20)
  })

  it('loads a month holding more than one request', async () => {
    docs = Array.from({ length: 250 }, (_, i) => ({ id: String(i), title: `M${i};`, eventDate: at(11, 3) }))
    await open('calendar')
    await click(button(/^\+\d+$/)!)
    expect(shown()).toBe(250)
  })

  it('keeps a document without that date on the day it was created', async () => {
    docs = [{ id: '1', title: 'Undated;', createdAt: at(11, 4) }]
    await open('calendar')
    expect(shown()).toBe(1)
  })
})

describe('guards', () => {
  it('moves nothing into the column of the empty values', async () => {
    docs[0]!.status = null
    await open('kanban')
    const [first, unknown] = [columns()[0]!, columns().find((c) => c.firstElementChild!.textContent!.startsWith('Unknown'))!]
    await act(async () => {
      first.querySelector('[draggable="true"]')!.dispatchEvent(new Event('dragstart', { bubbles: true }))
    })
    await act(async () => {
      unknown.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    })
    await settle()
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
  })

  it('starts over at page 1 when the filter changes', async () => {
    await open('cards')
    await click(button(/next/i)!)
    requests = []
    list.query = { where: { status: { equals: 'todo' } } }
    await render()
    expect(requests.map((url) => url.searchParams.get('page'))).toEqual(['1'])
  })

  it('says a load failed instead of keeping the documents of another filter', async () => {
    await open('cards')
    expect(shown()).toBeGreaterThan(0)
    vi.mocked(fetch).mockImplementation(async () => new Response('{}', { status: 400 }))
    list.query = { where: { nope: { equals: '1' } } }
    await render()
    expect(shown()).toBe(0)
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('could not be loaded')
  })

  it('ignores the answer to a filter that has since changed', async () => {
    await open('cards')
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('E1%3B')) await held
      return server(String(url))
    })
    list.query = { where: { title: { equals: 'E1;' } } }
    await render()
    list.query = { where: { title: { equals: 'E2;' } } }
    await render()
    release()
    await settle()
    expect(shown()).toBe(1)
    expect(container.textContent).toContain('E2;')
  })

  it('says how much of a very full month is left out', async () => {
    docs = Array.from({ length: 1100 }, (_, i) => ({ id: String(i), title: `M${i};`, eventDate: at(11, 3) }))
    await open('calendar')
    expect(container.querySelector('[role="status"]')!.textContent).toContain('1000 of 1100')
  })

  it('does not empty the `and` list of the query it was given', async () => {
    const and = [{ status: { equals: 'todo' } }]
    list.query = { where: { and }, search: 'E1' }
    await open('cards')
    await render()
    expect(and).toHaveLength(1)
  })
})

describe.each(['cards', 'gallery', 'kanban', 'calendar'] as const)('%s view', (mode) => {
  const asked = () => requests.map((url) => decodeURIComponent(url.search))

  it('sends the filter, the search and the sort of the list', async () => {
    list.query = { where: { or: [{ and: [{ status: { equals: 'doing' } }] }] }, search: 'E3', sort: '-title' }
    await open(mode)
    expect(requests.length).toBeGreaterThan(0)
    for (const query of asked()) {
      expect(query).toContain('[status][equals]=doing')
      expect(query).toContain('[title][like]=E3')
      expect(query).toContain('sort=-title')
    }
  })

  it('follows a filter changed afterwards', async () => {
    await open(mode)
    requests = []
    list.query = { where: { title: { equals: 'E31;' } } }
    await render()
    expect(asked().every((q) => q.includes('[title][equals]=E31;'))).toBe(true)
    expect(requests.length).toBeGreaterThan(0)
  })

  it('leaves the search and filter controls on screen', async () => {
    await open(mode)
    expect(container.querySelector('style')!.textContent).not.toContain('.list-controls')
  })
})
