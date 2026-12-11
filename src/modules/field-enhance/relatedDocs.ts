'use client'

import { useEffect, useState } from 'react'

export interface DocRef {
  collection: string
  id: number | string
}

/**
 * The documents a relationship or upload value points to. The value is an id, a
 * `{ relationTo, value }` pair on a polymorphic field, or a list of either.
 */
export function relatedRefs(value: unknown, relationTo: string | string[] | undefined): DocRef[] {
  const items = Array.isArray(value) ? value : [value]

  return items.flatMap((item) => {
    let collection = typeof relationTo === 'string' ? relationTo : undefined
    let id: unknown = item
    if (item && typeof item === 'object') {
      const entry = item as { id?: unknown; relationTo?: unknown; value?: unknown }
      if (typeof entry.relationTo === 'string') {
        collection = entry.relationTo
        id = entry.value
      } else {
        id = entry.id
      }
    }
    const valid = typeof id === 'number' || (typeof id === 'string' && id !== '')
    return collection && valid ? [{ collection, id: id as number | string }] : []
  })
}

/** The document, loaded as the signed-in account; `null` while loading or refused. */
export function useRelatedDoc(collection: string, id: number | string): Record<string, unknown> | null {
  const [doc, setDoc] = useState<Record<string, unknown> | null>(null)

  useEffect(() => {
    let mounted = true
    fetch(`/api/${collection}/${encodeURIComponent(id)}?depth=0`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted) setDoc(data)
      })
      .catch(() => {
        if (mounted) setDoc(null)
      })
    return () => {
      mounted = false
    }
  }, [collection, id])

  return doc
}

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif']

function hasImageExtension(path: unknown): boolean {
  if (typeof path !== 'string') return false
  return IMAGE_EXTENSIONS.includes(path.split('?')[0]!.split('.').pop()!.toLowerCase())
}

/** Address of the image behind an upload document (or a plain image address). */
export function imageUrlOf(doc: unknown): string | null {
  if (typeof doc === 'string') {
    return (doc.startsWith('/') || doc.startsWith('http')) && hasImageExtension(doc) ? doc : null
  }
  if (!doc || typeof doc !== 'object') return null

  const { url, filename, mimeType } = doc as { url?: unknown; filename?: unknown; mimeType?: unknown }
  if (typeof url !== 'string') return null
  const isImage = typeof mimeType === 'string'
    ? mimeType.startsWith('image/')
    : hasImageExtension(filename) || hasImageExtension(url)
  return isImage ? url : null
}
