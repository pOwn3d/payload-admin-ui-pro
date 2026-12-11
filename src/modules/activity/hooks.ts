import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'
import { SENSITIVE_FIELDS } from '../../types.js'
import { tracksFieldNames } from './settings.js'
import { executeNotificationRules } from './notificationRules.js'
import type { NotificationRule, NotificationEvent } from './notificationRules.js'
import type { WebhookFetchOptions } from '../../utils/ssrf.js'

const SENSITIVE_SET = new Set<string>(SENSITIVE_FIELDS)

export interface ActivityHookOptions {
  /** Slug of the collection the `user` relationship points at. */
  userCollectionSlug?: string
  /** Internal hosts the plugin config explicitly allows as webhook targets. */
  webhookAllowedHosts?: string[]
  /** `activity.trackFields`, used while the settings global holds no value. */
  trackFields?: boolean
}

/**
 * The `user` relationship on the audit log points at ONE collection — the admin
 * one. Writing `req.user.id` unconditionally stored a `customers` id in it as
 * soon as a front-office account changed a document: a dangling foreign key on
 * Postgres, and a row that renders as another user entirely. `userName` still
 * records who acted, so nothing is lost from the trail.
 */
function relationUserId(
  req: { user?: { id?: unknown; collection?: string } | null; payload?: { config?: { admin?: { user?: string } } } },
  options?: ActivityHookOptions,
): unknown {
  const user = req.user
  if (!user) return undefined
  const expected = options?.userCollectionSlug || req.payload?.config?.admin?.user
  if (expected && user.collection && user.collection !== expected) return undefined
  return user.id
}

/** How long the autosaves of one editor on one document share a journal entry. */
const AUTOSAVE_GROUP_MS = 10 * 60_000

interface AutosaveGroup {
  logId: number | string
  editor: string
  expires: number
  docTitle: string
  changedFields: string[]
}

// Per server instance, like presence: several instances write a few more
// entries, never fewer.
const autosaveGroups = new Map<string, AutosaveGroup>()

/**
 * An autosave of a draft. Payload hands the hook no flag, only the request's
 * query string — which any client can set, so it counts only where the
 * collection really autosaves and the write did not publish anything.
 */
function isAutosave(
  req: { query?: Record<string, unknown> },
  collection: { versions?: unknown } | undefined,
  doc: Record<string, unknown>,
): boolean {
  const flag = req.query?.autosave
  const versions = collection?.versions as { drafts?: { autosave?: unknown } } | undefined
  return (flag === 'true' || flag === true) && Boolean(versions?.drafts?.autosave) && doc._status === 'draft'
}

/**
 * Create afterChange hook for activity logging.
 * Logs create and update actions with changed field names. The autosaves of one
 * editor are grouped into one entry, which also fires the notification rules once.
 *
 * Security:
 * - Never logs values — only field names
 * - Skips sensitive fields (password, token, apiKey, etc.)
 * - Uses internal API (bypasses access control) for log creation
 */
export function createAfterChangeHook(
  logCollectionSlug: string,
  collectionSlug: string,
  options?: ActivityHookOptions,
): CollectionAfterChangeHook {
  return async ({ collection, doc, previousDoc, operation, req }) => {
    // Don't log if no user (system operations) or if logging the log itself
    if (!req.user) return doc
    if (collectionSlug === logCollectionSlug) return doc

    try {
      // Determine which fields changed (for updates)
      let changedFields: string[] = []
      if (
        operation === 'update' &&
        previousDoc &&
        (await tracksFieldNames(req.payload as never, options?.trackFields ?? true))
      ) {
        changedFields = getChangedFields(previousDoc, doc)
      }

      // Extract a display title
      const docTitle = extractTitle(doc)
      const userName = req.user.email || req.user.name || `User ${req.user.id}`
      const timestamp = new Date().toISOString()
      const action = operation === 'create' ? 'create' : 'update'

      const groupKey = `${logCollectionSlug}:${collectionSlug}:${doc.id}`
      const editor = `${req.user.collection}:${req.user.id}`
      const autosave = operation === 'update' && isAutosave(req as never, collection, doc)
      const group = autosaveGroups.get(groupKey)

      if (autosave && group && group.editor === editor && Date.now() < group.expires) {
        const merged = [...new Set([...group.changedFields, ...changedFields])]
        if (merged.length === group.changedFields.length && docTitle === group.docTitle) return doc
        try {
          await req.payload.update({
            collection: logCollectionSlug,
            id: group.logId,
            data: { changedFields: merged, docTitle },
            overrideAccess: true,
          })
          group.changedFields = merged
          group.docTitle = docTitle
          return doc
        } catch {
          // The entry is gone (purged): write a new one below.
        }
      }
      // Anything else closes the group: the next autosave gets its own entry.
      autosaveGroups.delete(groupKey)

      const entry = await req.payload.create({
        collection: logCollectionSlug,
        data: {
          user: relationUserId(req, options),
          userName,
          action,
          collection: collectionSlug,
          docId: String(doc.id),
          docTitle,
          changedFields,
          timestamp,
        },
        // Bypass access control — hooks create logs internally
        overrideAccess: true,
      })

      if (autosave && entry) {
        const now = Date.now()
        for (const [key, open] of autosaveGroups) {
          if (open.expires <= now) autosaveGroups.delete(key)
        }
        autosaveGroups.set(groupKey, {
          logId: (entry as { id: number | string }).id,
          editor,
          expires: now + AUTOSAVE_GROUP_MS,
          docTitle,
          changedFields,
        })
      }

      // Fire notification rules (fire-and-forget, never blocks)
      fireNotificationRulesFromSettings(req.payload, {
        action,
        collection: collectionSlug,
        docId: String(doc.id),
        docTitle,
        userName,
        timestamp,
      }, doc as Record<string, unknown>, { allowedHosts: options?.webhookAllowedHosts })
    } catch {
      // Logging failure must never break the main operation
    }

    return doc
  }
}

/**
 * Create afterDelete hook for activity logging.
 */
export function createAfterDeleteHook(
  logCollectionSlug: string,
  collectionSlug: string,
  options?: ActivityHookOptions,
): CollectionAfterDeleteHook {
  return async ({ doc, req }) => {
    if (!req.user) return doc
    if (collectionSlug === logCollectionSlug) return doc

    autosaveGroups.delete(`${logCollectionSlug}:${collectionSlug}:${doc.id}`)

    try {
      const docTitle = extractTitle(doc)
      const userName = req.user.email || req.user.name || `User ${req.user.id}`
      const timestamp = new Date().toISOString()

      await req.payload.create({
        collection: logCollectionSlug,
        data: {
          user: relationUserId(req, options),
          userName,
          action: 'delete',
          collection: collectionSlug,
          docId: String(doc.id),
          docTitle,
          changedFields: [],
          timestamp,
        },
        overrideAccess: true,
      })

      // Fire notification rules (fire-and-forget, never blocks)
      fireNotificationRulesFromSettings(req.payload, {
        action: 'delete',
        collection: collectionSlug,
        docId: String(doc.id),
        docTitle,
        userName,
        timestamp,
      }, doc as Record<string, unknown>, { allowedHosts: options?.webhookAllowedHosts })
    } catch {
      // Logging failure must never break the main operation
    }

    return doc
  }
}

/**
 * Compare two document snapshots and return changed field names.
 * Skips sensitive fields entirely.
 */
function getChangedFields(prev: Record<string, unknown>, next: Record<string, unknown>): string[] {
  const changed: string[] = []
  const allKeys = new Set([...Object.keys(prev), ...Object.keys(next)])

  for (const key of allKeys) {
    // Skip Payload internal fields
    if (key.startsWith('_') && key !== '_status') continue
    // Skip sensitive fields (exact match + pattern detection)
    if (SENSITIVE_SET.has(key)) continue
    const lower = key.toLowerCase()
    if (lower.includes('password') || lower.includes('secret') || lower.includes('token') || lower.includes('apikey')) continue
    // Skip timestamps (always change)
    if (key === 'updatedAt' || key === 'createdAt') continue

    if (JSON.stringify(prev[key]) !== JSON.stringify(next[key])) {
      changed.push(key)
    }
  }

  return changed
}

/**
 * Extract a human-readable title from a document.
 */
function extractTitle(doc: Record<string, unknown>): string {
  if (typeof doc.title === 'string') return doc.title
  if (typeof doc.name === 'string') return doc.name
  if (typeof doc.subject === 'string') return doc.subject
  if (typeof doc.filename === 'string') return doc.filename
  if (typeof doc.email === 'string') return doc.email
  return `#${doc.id}`
}

/**
 * Read notification rules from AdminUiPro settings and execute them.
 * Fully fire-and-forget — errors are silently swallowed.
 * Uses a simple in-memory cache (60s TTL) to avoid reading the global on every hook.
 */
let _rulesCache: { rules: NotificationRule[]; expiry: number } | null = null
const RULES_CACHE_TTL_MS = 60_000

function fireNotificationRulesFromSettings(
  payload: any,
  event: NotificationEvent,
  doc?: Record<string, unknown>,
  webhookOptions?: WebhookFetchOptions,
): void {
  const now = Date.now()

  // If cache is fresh, use it directly
  if (_rulesCache && now < _rulesCache.expiry) {
    executeNotificationRules(_rulesCache.rules, event, doc, webhookOptions)
    return
  }

  // Otherwise fetch settings async and fire rules when ready
  payload
    .findGlobal({ slug: 'aup-settings', depth: 0, overrideAccess: true })
    .then((settings: any) => {
      const rawRules = settings?.activityConfig?.notificationRules
      const rules: NotificationRule[] = Array.isArray(rawRules)
        ? rawRules.map((r: any) => ({
            id: r.id,
            event: r.event,
            collection: r.collection || '*',
            channel: r.channel,
            webhookUrl: r.webhookUrl,
            // Normalize flat condition fields into the condition object
            condition: r.conditionField && r.conditionEquals
              ? { field: r.conditionField, equals: r.conditionEquals }
              : undefined,
          }))
        : []
      _rulesCache = { rules, expiry: Date.now() + RULES_CACHE_TTL_MS }
      executeNotificationRules(rules, event, doc, webhookOptions)
    })
    .catch(() => {
      // Settings read failure must never surface
    })
}
