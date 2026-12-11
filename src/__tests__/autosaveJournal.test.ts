import { describe, it, expect, vi, afterEach } from 'vitest'
import { createAfterChangeHook, createAfterDeleteHook } from '../modules/activity/hooks.js'

const webhooks = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock('../modules/activity/notificationRules.js', () => ({
  executeNotificationRules: (_rules: unknown, event: { action: string }) => webhooks.calls.push(event.action),
}))

const autosaving = { slug: 'posts', versions: { drafts: { autosave: { interval: 800 } } } }
const admin = { id: 1, collection: 'users', email: 'a@example.com' }
const other = { id: 2, collection: 'users', email: 'b@example.com' }

let nextDoc = 0

/** One document of a journaled collection, over an in-memory journal. */
function journal(collection: object = autosaving) {
  const rows: Array<Record<string, any>> = []
  const docId = `doc-${++nextDoc}`
  const payload = {
    config: { admin: { user: 'users' } },
    findGlobal: vi.fn(async () => ({})),
    create: vi.fn(async ({ data }: any) => {
      const row = { id: rows.length + 1, ...data }
      rows.push(row)
      return row
    }),
    update: vi.fn(async ({ id, data }: any) => Object.assign(rows.find((r) => r.id === id)!, data)),
  }
  const hook = createAfterChangeHook('activity-log', 'posts')
  let stored: Record<string, unknown> = { id: docId, title: 'Draft' }
  const save = async (
    changes: Record<string, unknown>,
    { autosave = true, status = 'draft', user = admin } = {},
  ) => {
    const previousDoc = { _status: 'draft', ...stored }
    stored = { ...previousDoc, ...changes, _status: status }
    await (hook as any)({
      collection,
      operation: 'update',
      previousDoc,
      doc: stored,
      req: { user, payload, query: autosave ? { autosave: 'true', draft: 'true' } : {} },
    })
  }
  const remove = () =>
    (createAfterDeleteHook('activity-log', 'posts') as any)({
      doc: { id: docId },
      req: { user: admin, payload },
    })
  return { rows, payload, save, remove }
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => {
  vi.useRealTimers()
  webhooks.calls.length = 0
})

describe('autosaves in the journal', () => {
  it('adds one entry for five autosaves, keeping every field name and the last title', async () => {
    const { rows, save } = journal()
    await save({ body: 'a' })
    await save({ body: 'ab' })
    await save({ excerpt: 'x' })
    await save({ title: 'Hello' })
    await save({ body: 'abc' })
    await settled()

    expect(rows).toHaveLength(1)
    expect(rows[0]!.docTitle).toBe('Hello')
    expect([...rows[0]!.changedFields].sort()).toEqual(['body', 'excerpt', 'title'])
    expect(webhooks.calls).toEqual(['update'])
  })

  it('journals the publication that follows, then starts a new group', async () => {
    const { rows, save } = journal()
    await save({ body: 'a' })
    await save({}, { autosave: false, status: 'published' })
    await save({ body: 'b' })
    await save({ body: 'bc' })
    expect(rows).toHaveLength(3)
  })

  it('starts a new entry for another editor', async () => {
    const { rows, save } = journal()
    await save({ body: 'a' })
    await save({ body: 'ab' }, { user: other })
    await save({ body: 'abc' })
    expect(rows.map((r) => r.userName)).toEqual(['a@example.com', 'b@example.com', 'a@example.com'])
  })

  it('starts a new entry once the window has passed', async () => {
    vi.useFakeTimers({ now: new Date('2026-09-08T12:00:00Z') })
    const { rows, save } = journal()
    await save({ body: 'a' })
    vi.advanceTimersByTime(9 * 60_000)
    await save({ body: 'ab' })
    vi.advanceTimersByTime(2 * 60_000)
    await save({ body: 'abc' })
    expect(rows).toHaveLength(2)
  })

  it('writes a new entry when the grouped one is gone', async () => {
    const { rows, payload, save } = journal()
    await save({ body: 'a' })
    payload.update.mockRejectedValueOnce(new Error('Not Found'))
    await save({ excerpt: 'x' })
    expect(rows).toHaveLength(2)
  })

  it('starts over after a deletion', async () => {
    const { rows, save, remove } = journal()
    await save({ body: 'a' })
    await remove()
    await save({ body: 'b' })
    expect(rows.map((r) => r.action)).toEqual(['update', 'delete', 'update'])
  })

  // The query string alone must not be a way to keep a write out of the journal.
  it.each([
    ['a collection without autosave', { slug: 'posts', versions: { drafts: { autosave: false } } }, 'draft'],
    ['a collection without versions', { slug: 'posts' }, undefined],
    ['a published result', autosaving, 'published'],
  ])('journals every write flagged autosave on %s', async (_label, collection, status) => {
    const { rows, save } = journal(collection)
    await save({ body: 'a' }, { status: status as string })
    await save({ body: 'b' }, { status: status as string })
    expect(rows).toHaveLength(2)
  })
})
