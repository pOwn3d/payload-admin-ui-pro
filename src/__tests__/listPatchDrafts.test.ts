// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement, type FunctionComponent } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CalendarListView } from '../modules/list-views/CalendarListView.js'
import { KanbanListView } from '../modules/list-views/KanbanListView.js'
import { InlineEditCell } from '../modules/list-views/InlineEditCell.js'
import { BulkEditModal } from '../modules/list-views/BulkEditModal.js'
import { BulkActionBar } from '../modules/list-views/BulkActionBar.js'
import { bulkUpdateStatus } from '../modules/list-views/useBulkSelect.js'
import { CardListView } from '../modules/list-views/CardListView.js'

/**
 * Every list-view write on a published document that has a pending draft. The
 * fake server follows Payload's updateByID: a PATCH merges onto the LATEST
 * version, and only `draft=true` leaves the published document alone.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type Doc = Record<string, unknown>

const at = (day: number) => new Date(2026, 11, day, 12).toISOString()

let root: Root
let container: HTMLElement
let published: Doc
let latest: Doc
let writes: string[]
let readStatus: number

const BASE: Doc = { id: '1', title: 'Live title', status: 'todo', eventDate: at(12), _status: 'published' }
const pendingDraft = () => {
  latest = { ...published, title: 'Draft title', _status: 'draft' }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  published = { ...BASE }
  latest = { ...BASE }
  writes = []
  readStatus = 200
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(url, 'http://localhost')
      if (pathname !== '/api/events/1') return new Response('{}', { status: 404 })
      const asDraft = searchParams.get('draft') === 'true'
      if (init?.method === 'PATCH') {
        writes.push(url)
        const body = JSON.parse(init.body as string) as Doc
        latest = { ...latest, ...body, ...(asDraft ? { _status: 'draft' } : {}) }
        if (!asDraft) published = { ...latest }
        return new Response('{}')
      }
      return new Response(JSON.stringify(asDraft ? latest : published), { status: readStatus })
    }),
  )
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

async function render<P extends object>(component: FunctionComponent<P>, props: P) {
  await act(async () => root.render(createElement(component, props)))
}

async function fire(el: Element, event: Event) {
  await act(async () => {
    el.dispatchEvent(event)
  })
}

async function type(input: Element, value: string) {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

const click = (el: Element) => fire(el, new MouseEvent('click', { bubbles: true }))
const button = (text: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === text)!
const notice = () => container.querySelector('[role="status"]')?.textContent ?? ''

type Action = [name: string, run: () => Promise<unknown>, field: string, value: unknown]

async function dragCalendar() {
  await render(CalendarListView, {
    collection: 'events',
    docs: [published],
    calendarConfig: { dateField: 'eventDate' },
  } as never)
  await fire(container.querySelector('.aup-calendar-cell a')!, new Event('dragstart', { bubbles: true }))
  const cell = [...container.querySelectorAll('.aup-calendar-cell')].find(
    (c) => c.firstElementChild!.textContent === '20',
  )!
  await fire(cell, new Event('drop', { bubbles: true, cancelable: true }))
}

async function dragKanban() {
  await render(KanbanListView, {
    collection: 'events',
    docs: [published],
    kanbanConfig: { statusField: 'status', columns: ['todo', 'done'] },
  } as never)
  await fire(container.querySelector('[draggable="true"]')!, new Event('dragstart', { bubbles: true }))
  await fire(container.querySelectorAll('.aup-kanban-column')[1], new Event('drop', { bubbles: true, cancelable: true }))
}

async function editInline() {
  await render(InlineEditCell, { collection: 'events', docId: '1', fieldName: 'status', value: 'todo' })
  await fire(container.querySelector('[role="button"]')!, new MouseEvent('dblclick', { bubbles: true }))
  const input = container.querySelector('input')!
  await type(input, 'done')
  await fire(input, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
}

async function editBulk(onComplete = vi.fn(), onClose = vi.fn(), selectedIds = ['1']) {
  await render(BulkEditModal, { collection: 'events', selectedIds, onComplete, onClose })
  const [field, value] = container.querySelectorAll('input')
  await type(field, 'status')
  await type(value, 'done')
  await click(button('Apply changes'))
}

const ACTIONS: Action[] = [
  ['calendar drag', dragCalendar, 'eventDate', at(20)],
  ['kanban drag', dragKanban, 'status', 'done'],
  ['inline edit', editInline, 'status', 'done'],
  ['bulk edit', () => editBulk(), 'status', 'done'],
  ['bulk status change', () => bulkUpdateStatus('events', ['1'], 'status', 'done'), 'status', 'done'],
]

describe.each(ACTIONS)('%s', (_name, run, field, value) => {
  it('leaves a published document with a pending draft untouched and saves into the draft', async () => {
    pendingDraft()
    await run()
    expect(published).toEqual(BASE)
    expect(latest).toMatchObject({ [field]: value, title: 'Draft title', _status: 'draft' })
  })

  it('writes the published document when there is no pending draft', async () => {
    await run()
    expect(published).toMatchObject({ [field]: value, title: 'Live title', _status: 'published' })
    expect(notice()).toBe('')
  })

  it('writes nothing when the document state cannot be read', async () => {
    pendingDraft()
    readStatus = 500
    await run()
    expect(writes).toEqual([])
  })
})

describe('drafts', () => {
  it('saves a never published document as before', async () => {
    published = latest = { ...BASE, _status: 'draft' }
    await editInline()
    expect(writes).toEqual(['/api/events/1'])
  })

  it('lets an explicit status change through: publishing the draft is what was asked', async () => {
    pendingDraft()
    await bulkUpdateStatus('events', ['1'], '_status', 'published')
    expect(published).toMatchObject({ title: 'Draft title', _status: 'published' })
  })

  it.each([
    ['calendar drag', dragCalendar],
    ['kanban drag', dragKanban],
    ['inline edit', editInline],
    ['bulk edit', () => editBulk()],
  ])('says so after a %s that went into the draft', async (_name, run) => {
    pendingDraft()
    await run()
    expect(notice()).toContain('pending draft')
  })

  it('does not show a kanban card in the new column when only the draft moved', async () => {
    pendingDraft()
    await dragKanban()
    const [todo, done] = container.querySelectorAll('.aup-kanban-column')
    expect(todo.querySelector('[draggable]')).not.toBeNull()
    expect(done.querySelector('[draggable]')).toBeNull()
  })

  it('keeps the bulk edit dialog open until the draft notice is closed', async () => {
    const onComplete = vi.fn()
    const onClose = vi.fn()
    pendingDraft()
    // Fake setTimeout too: the dialog auto-closes through it
    vi.useRealTimers()
    vi.useFakeTimers()
    await editBulk(onComplete, onClose)
    await act(async () => vi.advanceTimersByTime(5000))
    expect(onClose).not.toHaveBeenCalled()
    await click(button('Close'))
    expect(onComplete).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps the selection when closing a bulk edit that also had a failure', async () => {
    const onComplete = vi.fn()
    pendingDraft()
    await editBulk(onComplete, vi.fn(), ['1', 'missing'])
    await click(button('Close'))
    expect(onComplete).not.toHaveBeenCalled()
  })

  it.each([['another document', '2'], ['the same document again', '1']])(
    'drops the bulk status notice once deselected, then selecting %s',
    async (_name, next) => {
      const props = (selectedIds: string[]) => ({
        count: selectedIds.length, collection: 'events', selectedIds,
        statusField: 'status', statusOptions: ['todo', 'done'],
        onComplete: vi.fn(), onSelectAll: vi.fn(), onDeselectAll: vi.fn(),
      })
      pendingDraft()
      await render(BulkActionBar, props(['1']))
      await type(container.querySelector('select')!, 'done')
      expect(notice()).toContain('pending draft')

      await render(BulkActionBar, props([]))
      await render(BulkActionBar, props([next]))

      expect(container.querySelector('select')).not.toBeNull()
      expect(notice()).toBe('')
    },
  )

  it('puts the bulk status menu back, so the same value applies to an extended selection', async () => {
    const props = (selectedIds: string[]) => ({
      count: selectedIds.length, collection: 'events', selectedIds,
      statusField: 'status', statusOptions: ['todo', 'done'],
      onComplete: vi.fn(), onSelectAll: vi.fn(), onDeselectAll: vi.fn(),
    })
    const menu = () => container.querySelector('select')!
    pendingDraft()
    await render(BulkActionBar, props(['1']))
    await type(menu(), 'done')
    await render(BulkActionBar, props(['1', '2']))
    expect(menu().value).toBe('')

    writes = []
    await type(menu(), 'done')
    expect(writes).toEqual(['/api/events/1?draft=true'])
  })

  it('keeps the selection bar, with its notice, after a bulk status change into a draft', async () => {
    const onComplete = vi.fn()
    pendingDraft()
    await render(BulkActionBar, {
      count: 1, collection: 'events', selectedIds: ['1'],
      statusField: 'status', statusOptions: ['todo', 'done'],
      onComplete, onSelectAll: vi.fn(), onDeselectAll: vi.fn(),
    })
    await type(container.querySelector('select')!, 'done')
    expect(notice()).toBe('1 saved to a pending draft: published versions unchanged.')
    expect(onComplete).not.toHaveBeenCalled()
  })
})

/**
 * The state is read before writing, so a write is not sent at once any more: the
 * cards must not leave the page while an inline edit is still being saved.
 */
describe('inline edit inside a card', () => {
  const card = () => container.querySelector<HTMLElement>('[role="link"]')!

  async function startTitleEdit() {
    await fire(card().querySelector('[role="button"]')!, new MouseEvent('dblclick', { bubbles: true }))
    return card().querySelector<HTMLInputElement>('input[aria-label="title"]')!
  }

  const renderCards = () =>
    render(CardListView, {
      collection: 'events', docs: [published], totalDocs: 1, page: 1, limit: 20, onPageChange: vi.fn(),
    } as never)

  it.each(['Enter', 'Escape', 'F2'])('keeps %s to itself: the card opens the document on Enter', async (key) => {
    await renderCards()
    const parent = vi.fn()
    const target = key === 'F2' ? card().querySelector('[role="button"]')! : await startTitleEdit()
    // React delegates at the root container: listen above it
    document.body.addEventListener('keydown', parent)
    await fire(target, new KeyboardEvent('keydown', { key, bubbles: true }))
    document.body.removeEventListener('keydown', parent)
    expect(parent).not.toHaveBeenCalled()
  })

  it('does not navigate on a click elsewhere while an edit is open or saving', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    await renderCards()
    await startTitleEdit()
    await click(card())
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it('does not follow the kanban card link either', async () => {
    await render(KanbanListView, { collection: 'events', docs: [published] } as never)
    await fire(container.querySelector('[data-inline-edit] [role="button"]')!, new MouseEvent('dblclick', { bubbles: true }))
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    await fire(container.querySelector('a')!, event)
    expect(event.defaultPrevented).toBe(true)
  })
})
