// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Config, Field } from 'payload'
import { listViewsModule } from '../modules/list-views/plugin.js'
import { CustomListView } from '../modules/list-views/CustomListView.js'
import type { CollectionViewConfig } from '../types.js'

/**
 * Behavioural test of the calendar drag: the config goes through the plugin
 * exactly as in a host app, then the real view is mounted and a card is dragged.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Local-time ISO string, so the assertions hold in any timezone. */
const at = (day: number, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString()

const TITLE: Field = { name: 'title', type: 'text' }
const EVENT_DATE: Field = { name: 'eventDate', type: 'date' }

let root: Root
let container: HTMLElement
let doc: Record<string, unknown>
let patches: Array<{ url: string; body: Record<string, unknown> }>
let listCalls: number
let patchStatus: number | 'network'

function viewProps(fields: Field[], explicit?: CollectionViewConfig) {
  const config = listViewsModule(
    explicit ? { collections: { events: explicit } } : undefined,
    {},
  )({ collections: [{ slug: 'events', fields }] } as unknown as Config)
  return config.collections![0].admin!.custom!.listViews as Record<string, unknown>
}

async function mount(fields: Field[], explicit?: CollectionViewConfig) {
  const props = { ...viewProps(fields, explicit), collection: 'events', defaultView: 'calendar' }
  await act(async () => {
    root.render(createElement(CustomListView, props as never))
  })
}

const card = () => container.querySelector<HTMLAnchorElement>('.aup-calendar-cell a')!
const cell = (day: number) =>
  [...container.querySelectorAll('.aup-calendar-cell')].find((c) => c.firstElementChild!.textContent === String(day))!
const dayOfCard = () => card().closest('.aup-calendar-cell')!.firstElementChild!.textContent

async function drag(toDay: number) {
  await act(async () => {
    card().dispatchEvent(new Event('dragstart', { bubbles: true }))
  })
  await act(async () => {
    cell(toDay).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  doc = { id: '1', title: 'Launch', createdAt: at(3, 9), updatedAt: at(3, 9), eventDate: at(12, 14, 30) }
  patches = []
  listCalls = 0
  patchStatus = 200
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        if (patchStatus === 'network') throw new TypeError('Failed to fetch')
        const body = JSON.parse(init.body as string)
        patches.push({ url, body })
        if (patchStatus === 200) doc = { ...doc, ...body }
        return new Response('{}', { status: patchStatus })
      }
      if (url.startsWith('/api/events?')) {
        listCalls++
        return new Response(JSON.stringify({ docs: [doc], totalDocs: 1 }))
      }
      return new Response('{}')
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

describe('calendar drag and drop', () => {
  it('writes the detected date field, keeps the time of day and never touches createdAt', async () => {
    await mount([TITLE, EVENT_DATE])
    expect(dayOfCard()).toBe('12')

    await drag(20)

    expect(patches).toEqual([{ url: '/api/events/1', body: { eventDate: at(20, 14, 30) } }])
    expect(dayOfCard()).toBe('20')
    expect(listCalls).toBe(2)
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('sets the date at noon on a document that had none', async () => {
    delete doc.eventDate
    await mount([TITLE, EVENT_DATE])
    await drag(20)
    expect(patches[0].body).toEqual({ eventDate: at(20, 12) })
  })

  it('writes calendarConfig.dateField, ahead of cardConfig.subtitleField', async () => {
    await mount([TITLE, { name: 'publishedAt', type: 'date' }, EVENT_DATE], {
      views: ['table', 'calendar'],
      cardConfig: { subtitleField: 'publishedAt' },
      calendarConfig: { dateField: 'eventDate' },
    })
    await drag(20)
    expect(Object.keys(patches[0].body)).toEqual(['eventDate'])
  })

  it('still honours a date cardConfig.subtitleField', async () => {
    await mount([TITLE, { name: 'publishedAt', type: 'date' }, EVENT_DATE], {
      views: ['table', 'calendar'],
      cardConfig: { subtitleField: 'eventDate' },
    })
    await drag(20)
    expect(Object.keys(patches[0].body)).toEqual(['eventDate'])
  })

  it('never writes a date into a subtitleField that is not a date', async () => {
    await mount([TITLE, { type: 'row', fields: [{ name: 'excerpt', type: 'text' }] }, EVENT_DATE], {
      views: ['table', 'calendar'],
      cardConfig: { subtitleField: 'excerpt' },
    })
    await drag(20)
    expect(Object.keys(patches[0].body)).toEqual(['eventDate'])
  })

  it('never writes into a text field when the collection has no date at all', async () => {
    await mount([TITLE, { name: 'excerpt', type: 'text' }], {
      views: ['table', 'calendar'],
      cardConfig: { subtitleField: 'excerpt' },
      calendarConfig: { dateField: 'title' },
    })
    await drag(20)
    expect(patches).toEqual([])
  })

  it.each([
    ['no date field', undefined],
    ['createdAt', { dateField: 'createdAt' }],
    ['updatedAt', { dateField: 'updatedAt' }],
  ])('is read-only with %s', async (_label, calendarConfig) => {
    await mount([TITLE], { views: ['table', 'calendar'], calendarConfig })
    expect(card().getAttribute('draggable')).toBe('false')

    await drag(20)

    expect(patches).toEqual([])
    expect(dayOfCard()).toBe('3')
    expect(container.textContent).toContain('drag and drop is disabled')
  })

  const PAID_AT: Field = { name: 'paidAt', type: 'date', admin: { readOnly: true } }

  it.each<[string, Field]>([
    ['admin.readOnly', PAID_AT],
    ['admin.hidden', { name: 'paidAt', type: 'date', admin: { hidden: true } }],
    ['admin.disabled', { name: 'paidAt', type: 'date', admin: { disabled: true } }],
    ['hidden', { name: 'paidAt', type: 'date', hidden: true }],
    ['virtual', { name: 'paidAt', type: 'date', virtual: true }],
    ['a read-only row', { type: 'row', admin: { readOnly: true }, fields: [{ name: 'paidAt', type: 'date' }] }],
  ])('never auto-picks a date that is %s', async (_label, locked) => {
    await mount([TITLE, locked, EVENT_DATE])
    await drag(20)
    expect(patches.map((p) => Object.keys(p.body))).toEqual([['eventDate']])
  })

  it('is read-only when the only date is read-only', async () => {
    doc.paidAt = at(5, 10)
    await mount([TITLE, PAID_AT])
    expect(card().getAttribute('draggable')).toBe('false')
    await drag(20)
    expect(patches).toEqual([])
  })

  it.each<[string, Partial<CollectionViewConfig>]>([
    ['calendarConfig.dateField', { calendarConfig: { dateField: 'paidAt' } }],
    ['cardConfig.subtitleField', { cardConfig: { subtitleField: 'paidAt' } }],
  ])('shows but never writes a read-only date named by %s', async (_label, named) => {
    doc.paidAt = at(5, 10)
    await mount([TITLE, PAID_AT, EVENT_DATE], { views: ['table', 'calendar'], ...named })
    expect(dayOfCard()).toBe('5')
    expect(card().getAttribute('draggable')).toBe('false')

    await drag(20)

    expect(patches).toEqual([])
    expect(container.textContent).toContain('drag and drop is disabled')
  })

  it.each<[string, Field]>([
    ['unnamed tabs', { type: 'tabs', tabs: [{ label: 'Main', fields: [EVENT_DATE] }] }],
    ['a row', { type: 'row', fields: [EVENT_DATE] }],
    ['a collapsible', { type: 'collapsible', label: 'More', fields: [EVENT_DATE] }],
    ['an unnamed group', { type: 'group', fields: [EVENT_DATE] }],
  ])('detects a date placed in %s', async (_label, wrapper) => {
    await mount([TITLE, wrapper])
    expect(viewProps([TITLE, wrapper]).availableViews).toContain('calendar')
    await drag(20)
    expect(patches.map((p) => p.body)).toEqual([{ eventDate: at(20, 14, 30) }])
  })

  it.each<[string, Field]>([
    ['a named tab', { type: 'tabs', tabs: [{ name: 'meta', fields: [EVENT_DATE] }] }],
    ['a named group', { name: 'meta', type: 'group', fields: [EVENT_DATE] }],
  ])('does not pick a date nested in %s', async (_label, wrapper) => {
    await mount([TITLE, wrapper], { views: ['table', 'calendar'] })
    expect(card().getAttribute('draggable')).toBe('false')
  })

  it('does not write when an abandoned drag is followed by a foreign drop', async () => {
    await mount([TITLE, EVENT_DATE])
    await act(async () => {
      card().dispatchEvent(new Event('dragstart', { bubbles: true }))
    })
    await act(async () => {
      card().dispatchEvent(new Event('dragend', { bubbles: true }))
    })
    await act(async () => {
      cell(20).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    })
    expect(patches).toEqual([])
  })

  it.each([403, 'network' as const])('reports a failed save (%s) and reloads the view', async (status) => {
    patchStatus = status
    await mount([TITLE, EVENT_DATE])

    await drag(20)

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('could not be moved')
    expect(listCalls).toBe(2)
    expect(dayOfCard()).toBe('12')
  })
})

describe('a date nested in a group', () => {
  it('places the card on that date and does not offer to move it', async () => {
    doc = { ...doc, meta: { date: at(18) } }
    await mount([TITLE, { name: 'meta', type: 'group', fields: [{ name: 'date', type: 'date' }] }], {
      views: ['table', 'calendar'],
      calendarConfig: { dateField: 'meta.date' },
    })
    expect(dayOfCard()).toBe('18')
    expect(card().getAttribute('draggable')).toBe('false')
  })
})
