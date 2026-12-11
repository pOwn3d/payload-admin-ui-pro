import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Field } from 'payload'
import { createAdminUiProSettingsGlobal } from '../globals/AdminUiProSettings.js'
import { resolvePermissions, resolvePermissionsAsync } from '../utils/rbac.js'
import { withoutWebhookUrls } from '../modules/branding/exportableSettings.js'
import type { AdminUiProConfig } from '../types.js'

afterEach(() => {
  vi.restoreAllMocks()
})

type Rule = (args: { req: unknown }) => boolean | Promise<boolean>

function findField(fields: Field[], name: string): any {
  for (const field of fields) {
    if ((field as any).name === name) return field
    const hit = findField((field as any).fields || [], name)
    if (hit) return hit
  }
  return undefined
}

/** Request of an admin-collection member; `admin` is that collection's `access.admin`. */
const reqFor = (user: Record<string, unknown>, admin?: () => boolean | Promise<boolean>) => ({
  req: {
    user: { id: 1, collection: 'users', ...user },
    payload: {
      config: { admin: { user: 'users' } },
      collections: { users: { config: { access: admin ? { admin } : {} } } },
    },
  },
})

const rules = (config: AdminUiProConfig = {}) => {
  const global = createAdminUiProSettingsGlobal(config)
  return {
    write: global.access!.update as Rule,
    readGroup: findField(global.fields, 'activityConfig').access.read as Rule,
    readWebhook: findField(global.fields, 'webhookUrl').access?.read as Rule | undefined,
  }
}

const PROFILES = {
  admin: { role: 'admin' },
  unknownRole: { role: 'customer' },
  noRole: {},
}

describe('who may write aup-settings', () => {
  it.each([
    ['an unknown role', { role: 'customer' }],
    ['an unknown entry in roles', { roles: ['customer'] }],
    ['an empty roles list', { roles: [] }],
    ['a role held as a relation', { role: { id: 3 } }],
  ])('refuses %s', async (_label, user) => {
    expect(await rules().write(reqFor(user))).toBe(false)
  })

  it('keeps an account with no role information at all', async () => {
    expect(await rules().write(reqFor({}))).toBe(true)
    expect(await rules().write(reqFor({ role: null }))).toBe(true)
  })

  it('refuses an account the admin collection bars from the panel', async () => {
    expect(await rules().write(reqFor({}, () => false))).toBe(false)
    expect(await rules().write(reqFor({ role: 'admin' }, async () => false))).toBe(false)
    expect(await rules().write(reqFor({ role: 'admin' }, () => true))).toBe(true)
  })

  it('refuses when access.admin fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const admin = async () => {
      throw new Error('down')
    }
    expect(await rules().write(reqFor({ role: 'admin' }, admin))).toBe(false)
  })

  it.each(Object.entries(PROFILES))(
    'awaits an async resolver that refuses: %s',
    async (_label, user) => {
      const { write } = rules({ access: { permissions: async () => ({ settings: false }) } })
      expect(await write(reqFor(user))).toBe(false)
    },
  )

  it.each(Object.entries(PROFILES))('refuses when the resolver rejects: %s', async (_label, user) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { write } = rules({
      access: {
        permissions: async () => {
          throw new Error('boom')
        },
      },
    })
    expect(await write(reqFor(user))).toBe(false)
  })

  it('awaits an async resolver that grants', async () => {
    const { write } = rules({ access: { permissions: async () => ({ settings: true }) } })
    expect(await write(reqFor({ role: 'owner' }))).toBe(true)
  })

  it('does not hand settings to an unknown role when the resolver leaves the key out', async () => {
    const { write } = rules({ access: { permissions: () => ({ dashboard: 'view' }) } })
    expect(await write(reqFor({ role: 'customer' }))).toBe(false)
    expect(await write(reqFor({ role: 'admin' }))).toBe(true)
  })
})

describe('aupPermissions only ever narrows', () => {
  it('cannot raise a role', async () => {
    const user = { role: 'editor', aupPermissions: {} }
    expect(await rules().write(reqFor(user))).toBe(false)
    expect(resolvePermissions({ role: 'editor', aupPermissions: { settings: true } }).settings).toBe(false)
    expect(resolvePermissions({ role: 'user', aupPermissions: { dashboard: 'edit' } }).dashboard).toBe('view')
  })

  it('cannot undo the resolver', async () => {
    const p = await resolvePermissionsAsync(
      { role: 'admin', aupPermissions: { settings: true } },
      { access: { permissions: async () => ({ settings: false }) } },
    )
    expect(p.settings).toBe(false)
  })

  it('still lowers what the role grants', () => {
    const p = resolvePermissions({ role: 'admin', aupPermissions: { settings: false, dashboard: 'view' } })
    expect(p.settings).toBe(false)
    expect(p.dashboard).toBe('view')
    expect(p.branding).toBe('edit')
  })
})

describe('a resolver that cannot be used refuses', () => {
  it('an async one given to the synchronous helper', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const p = resolvePermissions(
      { role: 'admin' },
      { access: { permissions: async () => ({ settings: true }) } },
    )
    expect(p.settings).toBe(false)
  })

  it('one that returns nothing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { write } = rules({ access: { permissions: (() => undefined) as never } })
    expect(await write(reqFor({ role: 'admin' }))).toBe(false)
  })
})

describe('who may read a webhook URL', () => {
  it('refuses whoever may not write the settings', async () => {
    const { readWebhook } = rules({ access: { permissions: () => ({ settings: false }) } })
    expect(readWebhook, 'webhookUrl must carry its own read rule').toBeTypeOf('function')
    expect(await readWebhook!(reqFor({ role: 'admin' }))).toBe(false)
    expect(await rules().readWebhook!(reqFor({}, () => false))).toBe(false)
    expect(await rules().readWebhook!({ req: { user: null } })).toBe(false)
  })

  it('refuses an anonymous reader even when access.settings lets everyone write', async () => {
    const { readWebhook } = rules({ access: { settings: () => true } })
    expect(await readWebhook!({ req: { user: null } })).toBe(false)
  })

  it('follows a host-supplied access.settings rule', async () => {
    const { readWebhook } = rules({ access: { settings: ({ req }) => (req.user as any)?.role === 'owner' } })
    expect(await readWebhook!(reqFor({ role: 'admin' }))).toBe(false)
    expect(await readWebhook!(reqFor({ role: 'owner' }))).toBe(true)
  })

  it('allows whoever may write them', async () => {
    expect(await rules().readWebhook!(reqFor({ role: 'admin' }))).toBe(true)
  })

  it('keeps the activity group readable by a writer an async resolver names', async () => {
    const { readGroup } = rules({ access: { permissions: async () => ({ settings: true }) } })
    expect(await readGroup(reqFor({ role: 'owner' }))).toBe(true)
  })
})

describe('settings export', () => {
  it('leaves webhook URLs out and keeps the rest of each rule', () => {
    const out = withoutWebhookUrls({
      theme: { preset: 'custom' },
      activityConfig: {
        retentionDays: 30,
        notificationRules: [{ id: 'a', event: 'create', channel: 'webhook', webhookUrl: 'https://example.com/x' }],
      },
    })
    expect(out).toEqual({
      theme: { preset: 'custom' },
      activityConfig: { retentionDays: 30, notificationRules: [{ id: 'a', event: 'create', channel: 'webhook' }] },
    })
    expect(withoutWebhookUrls({ theme: {} })).toEqual({ theme: {} })
  })
})
