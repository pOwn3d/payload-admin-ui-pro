import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

const root = resolve(import.meta.dirname, '../..')

describe('published package', () => {
  it('ships no demo or development script', () => {
    const [{ files }] = JSON.parse(
      execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
        cwd: root,
        encoding: 'utf8',
      }),
    )
    const scripts = files.map((f) => f.path).filter((p) => p.startsWith('scripts/')).sort()
    expect(scripts).toEqual([
      'scripts/audit-dashboard-preferences.mjs',
      'scripts/preferences-audit.mjs',
      'scripts/verify-dist-imports.mjs',
    ])
    // npm itself is slow to start, well past the default 5 s on a loaded machine.
  }, 30_000)
})

describe('demo reset script', () => {
  const script = join(root, 'scripts/dev/demo-reset.sh')

  /**
   * Runs the script on a throwaway directory. `pnpm`, `curl` and `sleep` are
   * replaced by stubs: whatever the script does, it cannot reach a real server.
   */
  function run(unset) {
    const dir = mkdtempSync(join(tmpdir(), 'aup-demo-'))
    const bin = join(dir, 'bin')
    mkdirSync(bin)
    const stub = (name, body) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
    stub('pnpm', 'exit 0')
    stub('sleep', 'exit 0')
    stub(
      'curl',
      `echo "$@" >> "${dir}/calls"
case "$*" in
  *--data-binary*) cat > "${dir}/body" ;;
  *http_code*) printf 401 ;;
esac`,
    )
    writeFileSync(join(dir, 'demo.db'), 'old')
    const env = {
      PATH: `${bin}:${process.env.PATH}`,
      DEMO_DIR: dir,
      DEMO_EMAIL: 'demo@example.com',
      DEMO_PASSWORD: 'quote" and \\ backslash',
    }
    if (unset) delete env[unset]
    const result = spawnSync('bash', [script], { env, encoding: 'utf8', timeout: 20000 })
    const read = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : null)
    const out = { ...result, db: read('demo.db'), calls: read('calls'), body: read('body'), password: env.DEMO_PASSWORD }
    rmSync(dir, { recursive: true, force: true })
    return out
  }

  // It deletes every *.db under DEMO_DIR: a missing variable must stop it first.
  it.each(['DEMO_DIR', 'DEMO_EMAIL', 'DEMO_PASSWORD'])('stops before doing anything when %s is unset', (name) => {
    const result = run(name)
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(name)
    expect(result.db).toBe('old')
    expect(result.calls).toBeNull()
  })

  it('creates the account from the environment, off the command line', () => {
    const result = run()
    expect(result.status).toBe(0)
    expect(result.db).toBeNull()
    expect(JSON.parse(result.body)).toEqual({
      email: 'demo@example.com',
      password: result.password,
      name: 'Demo Admin',
    })
    expect(result.calls).not.toContain(result.password)
  })
})
