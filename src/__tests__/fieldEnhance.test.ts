// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement, type FC } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Config, Field } from 'payload'
import { fieldEnhanceModule } from '../modules/field-enhance/plugin.js'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const form = vi.hoisted(() => ({ value: undefined as unknown, disabled: false, setValue: vi.fn() }))
vi.mock('@payloadcms/ui', () => ({ useField: () => form }))

const { ToggleField } = await import('../modules/field-enhance/ToggleField.js')
const { RatingField } = await import('../modules/field-enhance/RatingField.js')
const { StatusBadgeField } = await import('../modules/field-enhance/StatusBadgeField.js')
const { ImagePreviewField } = await import('../modules/field-enhance/ImagePreviewField.js')
const { RelationCardField } = await import('../modules/field-enhance/RelationCardField.js')

const DOCS: Record<string, Record<string, unknown>> = {
  '/api/media/5': { id: 5, url: '/api/media/file/cat.png', filename: 'cat.png', mimeType: 'image/png' },
  '/api/media/6': { id: 6, url: '/api/media/file/dog', filename: 'dog', mimeType: 'image/webp' },
  '/api/media/7': { id: 7, url: '/api/media/file/terms.pdf', filename: 'terms.pdf', mimeType: 'application/pdf' },
  '/api/media/66f1c0ab': { id: '66f1c0ab', url: '/api/media/file/uuid.jpg', filename: 'uuid.jpg' },
  '/api/authors/3': { id: 3, name: 'Ada' },
  '/api/pages/3': { id: 3, title: 'About' },
}

let root: Root
let host: HTMLElement

beforeEach(() => {
  form.value = undefined
  form.disabled = false
  form.setValue.mockReset()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const doc = DOCS[url.split('?')[0]!]
    return doc ? Response.json(doc) : Response.json({}, { status: 404 })
  }))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

async function render(component: FC<any>, props: Record<string, unknown>) {
  await act(async () => root.render(createElement(component, { path: 'f', ...props } as never)))
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
}

describe.each([
  ['toggle', ToggleField, { label: 'Active' }, false],
  ['rating', RatingField, { max: 5 }, 2],
  ['status badge', StatusBadgeField, { options: ['draft', 'published'] }, 'draft'],
] as const)('%s field', (_name, component, field, value) => {
  const clickLast = () =>
    act(async () => [...host.querySelectorAll('button')].at(-1)!.click())

  it('writes the clicked value when editable', async () => {
    form.value = value
    await render(component, { field })
    await clickLast()

    expect(form.setValue).toHaveBeenCalledTimes(1)
  })

  // Payload hands a custom component no `readOnly` prop for `admin.readOnly`:
  // it only reaches it through the field config.
  it.each(['readOnly', 'disabled', 'admin.readOnly'] as const)('cannot be changed when %s', async (lock) => {
    form.value = value
    form.disabled = lock === 'disabled'
    await render(component, {
      field: lock === 'admin.readOnly' ? { ...field, admin: { readOnly: true } } : field,
      readOnly: lock === 'readOnly',
    })
    await clickLast()

    expect(form.setValue).not.toHaveBeenCalled()
    expect([...host.querySelectorAll('button')].every((b) => b.disabled)).toBe(true)
  })
})

describe('image preview', () => {
  const images = () => [...host.querySelectorAll('img')].map((img) => img.getAttribute('src'))
  const show = async (value: unknown, relationTo: string | string[] = 'media') => {
    form.value = value
    await render(ImagePreviewField, { field: { relationTo } })
  }

  it('loads the document behind a numeric id', async () => {
    await show(5)
    expect(images()).toEqual(['/api/media/file/cat.png'])
  })

  it('loads the document behind a string id', async () => {
    await show('66f1c0ab')
    expect(images()).toEqual(['/api/media/file/uuid.jpg'])
  })

  it('handles polymorphic and multiple values, and skips what is not an image', async () => {
    await show([{ relationTo: 'media', value: 6 }, { relationTo: 'media', value: 7 }], ['media', 'files'])
    expect(images()).toEqual(['/api/media/file/dog'])
  })

  it('follows a change of value and empties with it', async () => {
    await show(5)
    await show(6)
    expect(images()).toEqual(['/api/media/file/dog'])
    await show(null)
    expect(images()).toEqual([])
  })

  it('shows nothing for a document the account cannot read', async () => {
    await show(99)
    expect(images()).toEqual([])
  })
})

describe('relation card', () => {
  const cards = () => [...host.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent])
  const show = async (value: unknown, relationTo: string | string[]) => {
    form.value = value
    await render(RelationCardField, { field: { relationTo } })
  }

  it('loads the document behind a numeric id', async () => {
    await show(3, 'authors')
    expect(cards()).toEqual([['/admin/collections/authors/3', 'Adaauthors→']])
  })

  it('reads the collection of a polymorphic value from the value', async () => {
    await show({ relationTo: 'pages', value: 3 }, ['authors', 'pages'])
    expect(cards()).toEqual([['/admin/collections/pages/3', 'Aboutpages→']])
  })
})

describe('field enhance config', () => {
  const run = (fields: Field[]) =>
    fieldEnhanceModule({ aggressive: true }, {})({ collections: [{ slug: 'posts', fields }] } as unknown as Config)
      .collections![0]!.fields as unknown as Array<{ admin?: { components?: Record<string, unknown> } }>

  it('keeps a Field or Cell the host already set', () => {
    const [flag, status, score] = run([
      { name: 'flag', type: 'checkbox', admin: { components: { Field: '/Mine#Flag' } } },
      { name: 'status', type: 'select', options: ['a'], admin: { components: { Cell: '/Mine#Cell' } } },
      { name: 'score', type: 'number', max: 5, admin: { components: { Field: '/Mine#Score' } } },
    ])

    expect(flag!.admin!.components!.Field).toBe('/Mine#Flag')
    expect(status!.admin!.components!.Cell).toBe('/Mine#Cell')
    expect(status!.admin!.components!.Field).toContain('#StatusBadgeField')
    expect(score!.admin!.components!.Field).toBe('/Mine#Score')
  })

  it('carries the read-only state of a group down to its enhanced fields', () => {
    const [group] = run([
      {
        name: 'meta',
        type: 'group',
        admin: { readOnly: true },
        fields: [
          { name: 'flag', type: 'checkbox' },
          { type: 'row', fields: [{ name: 'nested', type: 'checkbox' }] },
          { name: 'open', type: 'checkbox', admin: { readOnly: false } },
        ],
      },
    ]) as any
    const [flag, row, open] = group.fields

    expect(flag.admin.readOnly).toBe(true)
    expect(row.fields[0].admin.readOnly).toBe(true)
    expect(open.admin.readOnly).toBe(false)
  })
})
