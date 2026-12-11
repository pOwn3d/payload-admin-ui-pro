import { describe, it, expect, vi } from 'vitest'
import { createDashboardEndpoints } from '../modules/dashboard/endpoints.js'

let id = 0

type Col = {
  slug: string
  admin?: { useAsTitle?: string }
  flattenedFields: Array<Record<string, unknown>>
}

const text = (name: string, extra: Record<string, unknown> = {}) => ({ name, type: 'text', ...extra })

/**
 * A Payload double that refuses, like the real one, a `where` naming a field the
 * collection does not have.
 */
function host(collections: Col[], docs: Record<string, Array<Record<string, unknown>>> = {}) {
  const find = vi.fn(async ({ collection, where }: { collection: string; where: any }) => {
    const col = collections.find((c) => c.slug === collection)!
    const clauses: Array<Record<string, { like: string }>> = where.or
    for (const clause of clauses) {
      for (const path of Object.keys(clause)) {
        if (!col.flattenedFields.some((f) => f.name === path)) throw new Error(`cannot be queried: ${path}`)
      }
    }
    return {
      docs: (docs[collection] || []).filter((doc) =>
        clauses.some((clause) =>
          Object.entries(clause).some(([path, { like }]) => String(doc[path] ?? '').includes(like)),
        ),
      ),
    }
  })
  return { config: { collections }, find }
}

async function search(payload: ReturnType<typeof host>, q: string, extra = '') {
  const endpoint = createDashboardEndpoints().find((e) => e.path === '/admin-ui-pro/search')!
  const res = await endpoint.handler({
    user: { id: ++id },
    url: `http://x/api/admin-ui-pro/search?q=${encodeURIComponent(q)}${extra}`,
    payload,
  } as never)
  return (await res.json()) as {
    results: Array<{ title: string; collection: string }>
    searched: number
    total: number
  }
}

describe('GET /admin-ui-pro/search over the fields a collection has', () => {
  it.each([
    ['title', 'title'],
    ['name', 'name'],
  ])('finds a document in a collection with `%s` only', async (_label, field) => {
    const payload = host([{ slug: 'posts', flattenedFields: [text(field)] }], {
      posts: [{ id: 1, [field]: 'Bonjour' }],
    })
    expect((await search(payload, 'Bonjour')).results).toMatchObject([{ title: 'Bonjour' }])
  })

  it('searches and shows the `useAsTitle` field', async () => {
    const payload = host(
      [{ slug: 'offers', admin: { useAsTitle: 'headline' }, flattenedFields: [text('headline')] }],
      { offers: [{ id: 1, headline: 'Bonjour' }] },
    )
    expect((await search(payload, 'Bonjour')).results).toMatchObject([{ title: 'Bonjour' }])
  })

  it('keeps apostrophes', async () => {
    const payload = host([{ slug: 'posts', flattenedFields: [text('title')] }], {
      posts: [{ id: 1, title: "L'été indien" }],
    })
    expect((await search(payload, "L'été")).results).toHaveLength(1)
  })

  it('leaves out fields a query cannot use', async () => {
    const payload = host([
      {
        slug: 'mixed',
        admin: { useAsTitle: 'id' },
        flattenedFields: [
          { name: 'title', type: 'relationship' },
          text('name', { virtual: true }),
          text('filename', { hidden: true }),
        ],
      },
    ])
    const body = await search(payload, 'Bonjour')
    expect(payload.find).not.toHaveBeenCalled()
    expect(body).toMatchObject({ searched: 0, total: 0 })
  })
})

describe('GET /admin-ui-pro/search collection limit', () => {
  const many = (count: number): Col[] =>
    Array.from({ length: count }, (_, i) => ({ slug: `c${i}`, flattenedFields: [text('title')] }))

  it('does not spend the limit on collections it cannot search', async () => {
    const unsearchable = Array.from({ length: 5 }, (_, i) => ({ slug: `n${i}`, flattenedFields: [] }))
    const payload = host([...unsearchable, ...many(1)], { c0: [{ id: 1, title: 'Bonjour' }] })
    expect((await search(payload, 'Bonjour')).results).toHaveLength(1)
  })

  it('says how many collections it searched out of how many', async () => {
    expect(await search(host(many(8)), 'Bonjour')).toMatchObject({ searched: 5, total: 8 })
    expect(await search(host(many(3)), 'Bonjour')).toMatchObject({ searched: 3, total: 3 })
    expect(await search(host(many(8)), 'Bonjour', '&collection=c7')).toMatchObject({
      searched: 1,
      total: 1,
    })
  })

  it('counts only the collections reached before the result cap', async () => {
    const docs = Object.fromEntries(
      many(5).map((c) => [c.slug, Array.from({ length: 5 }, (_, i) => ({ id: i, title: 'Bonjour' }))]),
    )
    const body = await search(host(many(5), docs), 'Bonjour')
    expect(body.results).toHaveLength(15)
    expect(body).toMatchObject({ searched: 3, total: 5 })
  })
})
