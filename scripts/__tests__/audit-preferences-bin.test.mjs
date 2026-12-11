import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, it, expect } from 'vitest'

/**
 * The shipped `aup-audit-preferences` bin, run as an integrator runs it: a real
 * Payload config, a real SQLite database, a child process.
 */

const root = resolve(import.meta.dirname, '../..')
const bin = join(root, 'scripts/audit-dashboard-preferences.mjs')
const SLUG = 'aup-prefs'

let host

const node = (file, args = [], env = {}) =>
  spawnSync(process.execPath, [file, ...args], {
    cwd: host,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      PAYLOAD_CONFIG_PATH: join(host, 'payload.config.mjs'),
      ...env,
      PAYLOAD_SECRET: 'test-only',
    },
    timeout: 60_000,
  })

const audit = (...args) => node(bin, args)

beforeAll(() => {
  // Inside the package, so the temporary host resolves the same node_modules.
  host = mkdtempSync(join(root, '.tmp-bin-'))
  writeFileSync(
    join(host, 'payload.config.mjs'),
    `import { buildConfig } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'

export default buildConfig({
  secret: 'test-only',
  db: sqliteAdapter({ client: { url: 'file:${join(host, 'host.db')}' } }),
  admin: { user: 'users' },
  telemetry: false,
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [],
      // Stands for a database that fails while the accounts are being read.
      hooks: { beforeOperation: [({ args, operation }) => {
        if (process.env.USERS_UNREADABLE && operation !== 'create') throw new Error('database is locked')
        return args
      }] },
    },
    { slug: '${SLUG}', fields: [{ name: 'user', type: 'relationship', relationTo: 'users' }] },
  ],
})
`,
  )
  writeFileSync(
    join(host, 'seed.mjs'),
    `import { getPayload } from 'payload'
import config from './payload.config.mjs'

const payload = await getPayload({ config })
const user = await payload.create({ collection: 'users', data: { email: 'a@example.com', password: 'test-only-password' } })
await payload.create({ collection: '${SLUG}', data: { user: user.id } })
await payload.create({ collection: '${SLUG}', data: {} })
process.exit(0)
`,
  )
  const seeded = node(join(host, 'seed.mjs'))
  if (seeded.status !== 0) throw new Error(seeded.stderr || seeded.stdout)
}, 90_000)

afterAll(() => rmSync(host, { recursive: true, force: true }))

const report = (run) => JSON.parse(run.stdout.slice(run.stdout.indexOf('{')))

// The steps share one database, in order.
describe('aup-audit-preferences', () => {
  it('reports the orphan row as JSON and exits 2 without deleting it', () => {
    for (let pass = 0; pass < 2; pass++) {
      const run = audit('--json', `--slug=${SLUG}`)
      expect(run.status, run.stderr).toBe(2)
      expect(report(run)).toMatchObject({ slug: SLUG, fixed: false })
      expect(report(run).orphans).toHaveLength(1)
      expect(report(run).ok).toHaveLength(1)
    }
  }, 90_000)

  it('exits 1 on an unknown option or an absent collection', () => {
    expect(audit('--force').status).toBe(1)
    expect(audit('--slug=nothing-here').status).toBe(1)
  }, 90_000)

  it('deletes nothing, and fails, when the accounts cannot be read', () => {
    const fix = node(bin, ['--fix', `--slug=${SLUG}`], { USERS_UNREADABLE: '1' })
    expect(fix.status).not.toBe(0)

    const after = audit('--json', `--slug=${SLUG}`)
    expect(report(after).ok).toHaveLength(1)
    expect(report(after).orphans).toHaveLength(1)
  }, 90_000)

  it('deletes the orphan with --fix, and only it', () => {
    const fix = audit('--fix', '--json', `--slug=${SLUG}`)
    expect(fix.status, fix.stderr).toBe(0)
    expect(report(fix).fixed).toBe(true)

    const after = audit('--json', `--slug=${SLUG}`)
    expect(after.status, after.stderr).toBe(0)
    expect(report(after).orphans).toEqual([])
    expect(report(after).ok).toHaveLength(1)
  }, 90_000)
})
