import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Field } from 'payload'
import { createAdminUiProSettingsGlobal } from '../globals/AdminUiProSettings.js'
import { activityModule } from '../modules/activity/plugin.js'
import { createActivityLogCollection } from '../modules/activity/collection.js'
import type { ActivityModuleConfig, AdminUiProConfig } from '../types.js'

afterEach(() => {
  vi.useRealTimers()
})

const NOW = new Date('2026-09-08T12:00:00.000Z')

/** A Payload double whose settings global holds `activityConfig`. */
function fakePayload(activityConfig?: Record<string, unknown>) {
  return {
    findGlobal: vi.fn(async () => (activityConfig ? { activityConfig } : {})),
    delete: vi.fn(async (_args: any) => ({ docs: [] })),
    create: vi.fn(async (_args: any) => ({})),
    config: { admin: { user: 'users' } },
  }
}

const cutoffOf = (payload: ReturnType<typeof fakePayload>) =>
  payload.delete.mock.calls[0]![0].where.timestamp.less_than

const admin = { id: 1, collection: 'users', role: 'admin', email: 'a@example.com' }

function built(moduleConfig: ActivityModuleConfig) {
  return activityModule(moduleConfig, { activity: moduleConfig })({
    collections: [{ slug: 'posts', fields: [] }],
  } as never)
}

async function runScheduledPurge(payload: ReturnType<typeof fakePayload>, config: ActivityModuleConfig) {
  const task = built({ retentionSchedule: true, ...config }).jobs!.tasks![0] as any
  await task.handler({ req: { payload } })
}

async function runManualPurge(payload: ReturnType<typeof fakePayload>, config: ActivityModuleConfig) {
  const endpoint = built(config).endpoints!.find((e) => e.path === '/admin-ui-pro/activity/cleanup')!
  return endpoint.handler({ user: admin, payload } as never)
}

describe.each([
  ['scheduled task', runScheduledPurge],
  ['manual endpoint', runManualPurge],
])('retention applied by the %s', (_label, run) => {
  it('is the one set in the admin panel', async () => {
    vi.useFakeTimers({ now: NOW })
    const payload = fakePayload({ retentionDays: 365 })
    await run(payload, { retentionDays: 90 })
    expect(cutoffOf(payload)).toBe('2025-09-08T12:00:00.000Z')
  })

  it('falls back to the plugin config when the panel holds none', async () => {
    vi.useFakeTimers({ now: NOW })
    const payload = fakePayload()
    await run(payload, { retentionDays: 90 })
    expect(cutoffOf(payload)).toBe('2026-06-10T12:00:00.000Z')
  })
})

describe('retention when the settings cannot be read', () => {
  it('deletes nothing', async () => {
    const payload = fakePayload()
    payload.findGlobal.mockRejectedValue(new Error('down'))
    await expect(runScheduledPurge(payload, { retentionDays: 90 })).rejects.toThrow('down')
    expect(payload.delete).not.toHaveBeenCalled()
  })
})

describe('changed field names', () => {
  async function recorded(payload: ReturnType<typeof fakePayload>, config: ActivityModuleConfig = {}) {
    const posts = built(config).collections!.find((c) => c.slug === 'posts')!
    await posts.hooks!.afterChange![0]!({
      doc: { id: 1, title: 'new' },
      previousDoc: { id: 1, title: 'old' },
      operation: 'update',
      req: { user: admin, payload },
    } as never)
    expect(payload.create).toHaveBeenCalledOnce()
    return payload.create.mock.calls[0]![0].data.changedFields
  }

  it('are recorded by default', async () => {
    expect(await recorded(fakePayload())).toEqual(['title'])
  })

  it('are not recorded once the panel option is off', async () => {
    expect(await recorded(fakePayload({ trackFields: false }))).toEqual([])
  })

  it('follow the plugin config while the panel holds no value', async () => {
    expect(await recorded(fakePayload(), { trackFields: false })).toEqual([])
  })

  it('let the panel override the plugin config', async () => {
    expect(await recorded(fakePayload({ trackFields: true }), { trackFields: false })).toEqual(['title'])
  })

  it('are left out, and the entry still written, when the settings cannot be read', async () => {
    const payload = fakePayload()
    payload.findGlobal.mockRejectedValue(new Error('down'))
    expect(await recorded(payload)).toEqual([])
  })
})

describe('activity log', () => {
  it('cannot be deleted through the API, even by an administrator', () => {
    const remove = createActivityLogCollection().access!.delete as (a: unknown) => boolean
    for (const user of [admin, { id: 2, collection: 'users' }]) {
      expect(remove({ req: { user, payload: { config: { admin: { user: 'users' } } } } })).toBe(false)
    }
  })

  it('keeps its table and records nothing with an empty collection list', () => {
    const config = built({ collections: [] })
    expect(config.collections!.map((c) => c.slug)).toContain('activity-log')
    expect(config.collections!.find((c) => c.slug === 'posts')!.hooks?.afterChange).toBeUndefined()
  })
})

function findField(fields: Field[], name: string): any {
  for (const field of fields) {
    if ((field as any).name === name) return field
    const hit = findField((field as any).fields || [], name)
    if (hit) return hit
  }
  return undefined
}

/** Names of the stored settings a panel user is shown, honouring section conditions. */
function shownSettings(config: AdminUiProConfig): string[] {
  const walk = (fields: Field[]): string[] =>
    fields.flatMap((field: any) => {
      if (field.type === 'ui') return []
      if (field.type === 'collapsible' && field.admin?.condition?.({}, {}, {}) === false) return []
      const nested = field.fields ? walk(field.fields) : []
      return field.name && field.type !== 'group' ? [field.name, ...nested] : nested
    })
  return walk(createAdminUiProSettingsGlobal(config).fields)
}

describe('settings screen', () => {
  it('no longer offers switches nothing reads', () => {
    const { fields } = createAdminUiProSettingsGlobal({})
    for (const name of ['modulesEnabled', 'listViewsConfig', 'fieldEnhanceConfig']) {
      expect(findField(fields, name), name).toBeUndefined()
    }
  })

  it.each([
    ['activity', ['retentionDays', 'trackFields', 'notificationRules']],
    ['dashboard', ['defaultWidgets', 'allowCustomization']],
    ['quickActions', ['shortcut', 'recentDocsCount']],
    ['branding', ['preset', 'brandName', 'loginBackground', 'faviconUrl']],
  ])('hides the %s settings when that module is off in code', (module, names) => {
    expect(shownSettings({})).toEqual(expect.arrayContaining(names))
    const off = shownSettings({ [module]: false })
    for (const name of names) expect(off, name).not.toContain(name)
  })

  it.each([0, 3, 90, 1000])('stays saveable with retentionDays: %i in the plugin config', (days) => {
    const field = findField(
      createAdminUiProSettingsGlobal({ activity: { retentionDays: days } }).fields,
      'retentionDays',
    )
    expect(field.defaultValue).toBe(days)
    expect(field.min).toBeLessThanOrEqual(days)
    expect(field.max).toBeGreaterThanOrEqual(days)
  })
})
