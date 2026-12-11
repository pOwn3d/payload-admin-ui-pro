/**
 * The requests behind the alternative list views: the list's own filter and
 * sort, narrowed to what each view shows (a page, a month, a kanban column).
 */
import type { DocItem } from './types.js'

export type Where = Record<string, unknown>

export interface ListParams {
  where?: Where
  sort?: string
  limit: number
  page?: number
  depth?: number
  select?: Record<string, unknown>
}

export interface ListResult {
  docs: DocItem[]
  totalDocs: number
  hasNextPage: boolean
}

/** Bracket notation, as Payload's REST API reads it: `where[or][0][title][like]=x`. */
export function toSearchParams(values: object): URLSearchParams {
  const params = new URLSearchParams()
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === '') return
    if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      for (const [child, inner] of Object.entries(value)) add(`${key}[${child}]`, inner)
      return
    }
    params.append(key, value instanceof Date ? value.toISOString() : String(value))
  }
  for (const [key, value] of Object.entries(values)) add(key, value)
  return params
}

/** Both conditions, either of which may be absent. */
export function andWhere(first: Where | undefined, second: Where): Where {
  return first && Object.keys(first).length > 0 ? { and: [first, second] } : second
}

export async function fetchList(collection: string, params: ListParams): Promise<ListResult> {
  const res = await fetch(`/api/${collection}?${toSearchParams(params)}`, { credentials: 'include' })
  if (!res.ok) throw new Error(`GET /api/${collection} failed: ${res.status}`)
  const data = (await res.json()) as Partial<ListResult>
  return { docs: data.docs ?? [], totalDocs: data.totalDocs ?? 0, hasNextPage: Boolean(data.hasNextPage) }
}

/** Every page of a query, up to `max` documents; `totalDocs` says what was left out. */
export async function fetchEvery(
  collection: string,
  params: Omit<ListParams, 'limit' | 'page'>,
  max = 1000,
): Promise<ListResult> {
  const docs: DocItem[] = []
  for (let page = 1; ; page++) {
    const result = await fetchList(collection, { ...params, limit: 100, page })
    docs.push(...result.docs)
    if (!result.hasNextPage || docs.length >= max) return { ...result, docs }
  }
}

/**
 * The documents a calendar shows for one month: those dated within it, and those
 * without that date, which the grid places on the day they were created.
 */
export function monthWhere(dateField: string, month: Date, timestamps = true): Where {
  const range = {
    greater_than_equal: new Date(month.getFullYear(), month.getMonth(), 1).toISOString(),
    less_than: new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString(),
  }
  const dated = { [dateField]: range }
  if (!timestamps || dateField === 'createdAt') return dated
  return { or: [dated, { and: [{ [dateField]: { exists: false } }, { createdAt: range }] }] }
}

/** `doc['meta.date']` for a nested field name. */
export function readPath(doc: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], doc)
}

/** A selected field is `true`; a group holds the fields selected inside it. */
type SelectTree = Map<string, SelectTree | true>

// `fromEntries` only creates own properties, whatever the field is called.
const toSelect = (tree: SelectTree): Record<string, unknown> =>
  Object.fromEntries([...tree].map(([key, node]) => [key, node === true ? true : toSelect(node)]))

/** `{ 'meta.date': true }` as the nested object `select` expects. */
export function selectOf(paths: string[]): Record<string, unknown> {
  const tree: SelectTree = new Map()
  paths: for (const path of paths) {
    const keys = path.split('.')
    let node = tree
    for (const key of keys.slice(0, -1)) {
      const child = node.get(key) ?? new Map()
      // The whole group is already selected.
      if (child === true) continue paths
      node.set(key, child)
      node = child
    }
    node.set(keys.at(-1)!, true)
  }
  return toSelect(tree)
}
