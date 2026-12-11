// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('../utils/useTranslation.js', () => ({ useAupT: () => (key: string) => key }))
const { ExportImportUI } = await import('../modules/branding/ExportImportUI.js')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('ExportImportUI', () => {
  it('does not put a webhook URL in the exported configuration', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      json: async () => ({
        id: 1,
        activityConfig: {
          notificationRules: [{ id: 'a', channel: 'webhook', webhookUrl: 'https://example.com/hook' }],
        },
      }),
    }))
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    await act(async () => root.render(createElement(ExportImportUI)))

    const exported = host.querySelector('pre')!.textContent!
    expect(exported).toContain('"channel": "webhook"')
    expect(exported).not.toContain('example.com')
    act(() => root.unmount())
  })
})
