import { describe, it, expect, vi } from 'vitest'
import { createAfterChangeHook } from '../modules/activity/hooks.js'
import { createActivityLogCollection } from '../modules/activity/collection.js'
import { createDashboardPreferencesCollection } from '../modules/dashboard/collection.js'

// Payload 4 flips two defaults the plugin relied on implicitly: the Local API
// stops bypassing access control, and collections start being versioned.
describe('Payload defaults the plugin does not rely on', () => {
  it('reads the notification rules with access control bypassed explicitly', async () => {
    const findGlobal = vi.fn(async () => ({}))
    const hook = createAfterChangeHook('activity-log', 'posts')
    await (hook as any)({
      doc: { id: 1, title: 'Hello' },
      operation: 'create',
      req: {
        user: { id: 1, collection: 'users', email: 'a@example.com' },
        payload: { config: { admin: { user: 'users' } }, create: vi.fn(async () => ({})), findGlobal },
      },
    })
    expect(findGlobal).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'aup-settings', overrideAccess: true }),
    )
  })

  it.each([
    ['activity-log', createActivityLogCollection()],
    ['dashboard-preferences', createDashboardPreferencesCollection()],
  ])('keeps %s unversioned', (_slug, collection) => {
    expect(collection.versions).toBe(false)
  })
})
