/** `draft`: saved into the pending draft, the published document did not change. */
export type PatchOutcome = 'saved' | 'draft' | 'failed'

/**
 * The write used by every list view.
 *
 * Payload merges a PATCH onto the LATEST version of a document. On a published
 * document with a pending draft, a plain PATCH therefore writes that draft, and
 * its `_status`, over the published document. Such a write has to go to the
 * draft (`?draft=true`). A body that sets `_status` is an explicit publish or
 * unpublish and is sent as is.
 */
export async function patchDoc(
  collection: string,
  id: string | number,
  body: Record<string, unknown>,
): Promise<PatchOutcome> {
  const url = `/api/${collection}/${id}`

  try {
    const toDraft = !('_status' in body) && (await hasPendingDraft(url))
    const res = await fetch(toDraft ? `${url}?draft=true` : url, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) return 'failed'
    return toDraft ? 'draft' : 'saved'
  } catch {
    return 'failed'
  }
}

/** Throws when the state cannot be read: writing blind could unpublish. */
async function hasPendingDraft(url: string): Promise<boolean> {
  if ((await readStatus(`${url}?depth=0`)) !== 'published') return false
  return (await readStatus(`${url}?depth=0&draft=true`)) === 'draft'
}

async function readStatus(url: string): Promise<unknown> {
  const res = await fetch(url, { credentials: 'include' })
  if (!res.ok) throw new Error(`GET failed: ${res.status}`)
  return ((await res.json()) as { _status?: unknown })._status
}
