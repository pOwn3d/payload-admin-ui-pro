// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { KeyboardShortcuts } from '../modules/quick-actions/KeyboardShortcuts.js'

/**
 * The plugin used to bind ⌘S to `.form-submit .btn`. On a drafts + autosave
 * collection there is no "Save draft" button, so the first match is "Publish":
 * saving put the draft online. Payload binds ⌘S itself; the plugin stays out.
 */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let clicked: string[]

beforeEach(() => {
  clicked = []
  document.body.innerHTML = `
    <form>
      <input id="title" />
      <textarea id="body"></textarea>
      <div id="editor" contenteditable="true"></div>
      <div class="form-submit"><button type="button" class="btn" id="publish">Publish</button></div>
      <button type="submit" id="submit">Submit</button>
    </form>
    <button type="button" class="template-default__nav-toggler" id="nav">Nav</button>
    <div id="plugin"></div>
  `
  // jsdom does not implement isContentEditable.
  Object.defineProperty(document.getElementById('editor')!, 'isContentEditable', { value: true })
  document.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault())
  document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => clicked.push(b.id)))

  root = createRoot(document.getElementById('plugin')!)
  act(() => root.render(createElement(KeyboardShortcuts, null, null)))
})

afterEach(() => {
  act(() => root.unmount())
})

function press(targetId: string | null, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  const target = targetId ? document.getElementById(targetId)! : document.body
  act(() => {
    target.dispatchEvent(event)
  })
  return event
}

describe('KeyboardShortcuts and ⌘S / Ctrl+S', () => {
  const targets = [null, 'title', 'body', 'editor']
  const combos: Array<[string, KeyboardEventInit]> = [
    ['⌘S', { key: 's', metaKey: true }],
    ['Ctrl+S', { key: 's', ctrlKey: true }],
    ['Ctrl+Shift+S', { key: 'S', ctrlKey: true, shiftKey: true }],
  ]

  for (const [name, init] of combos) {
    for (const target of targets) {
      it(`${name} from ${target ?? 'the page'} clicks nothing and is left to Payload`, () => {
        const event = press(target, init)

        expect(clicked).toEqual([])
        expect(event.defaultPrevented).toBe(false)
      })
    }
  }

  it('still toggles the sidebar with ⌘E', () => {
    const event = press(null, { key: 'e', metaKey: true })

    expect(clicked).toEqual(['nav'])
    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves ⌘E to the field while typing', () => {
    const event = press('title', { key: 'e', metaKey: true })

    expect(clicked).toEqual([])
    expect(event.defaultPrevented).toBe(false)
  })

  it('opens a help dialog that no longer advertises ⌘S', () => {
    press(null, { key: '/', metaKey: true })

    const dialog = document.querySelector('[role="dialog"]')!
    expect([...dialog.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(['⌘/', '⌘E', '⌘K', 'ESC'])
  })
})
