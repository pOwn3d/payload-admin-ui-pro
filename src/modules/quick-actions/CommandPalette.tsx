'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogA11y } from '../../utils/dialogA11y.js'

// ─── Types ──────────────────────────────────────────────────────────────────

interface PaletteItem {
  id: string
  label: string
  category: string
  href?: string
  icon?: string
  shortcut?: string
}

import { fetchCollections } from '../../utils/collectionsCache.js'
import { fetchSettings, paletteKey } from '../../utils/settingsCache.js'
import { useAupT } from '../../utils/useTranslation.js'

// Only the fields actually rendered below. Without `select`, Payload returns
// whole documents: a Lexical body weighs 40-50 KB, so a handful of rows on the
// default /admin page becomes megabytes serialised for a few lines of text.
// Unknown keys are ignored by Payload's select sanitizer, so listing the title
// candidates is safe on collections that only have some of them.
const RECENT_DOCS_SELECT = [
  'select[title]=true',
  'select[name]=true',
  'select[filename]=true',
  'select[email]=true',
].join('&')

interface CommandPaletteProps {
  /** Custom actions registered via plugin config */
  customActions?: Array<{
    id: string
    label: string
    icon?: string
    href: string
    shortcut?: string
  }>
}

// ─── Component ──────────────────────────────────────────────────────────────

/**
 * Command palette (⌘K / Ctrl+K).
 * Fuzzy search across collections, globals, admin views, and recent docs.
 *
 * Security:
 * - No external data injection — all items come from Payload API
 * - No dangerouslySetInnerHTML — React text rendering only
 * - No eval/Function — navigation via window.location
 * - Custom actions hrefs validated (must start with /)
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({ customActions }) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const t = useAupT()
  const [items, setItems] = useState<PaletteItem[]>([])
  const [searchResults, setSearchResults] = useState<PaletteItem[]>([])
  const [isSearching, setIsSearching] = useState(false)
  // Set only when the server searched some of the collections, not all of them
  const [searchLimit, setSearchLimit] = useState<{ searched: number; total: number } | null>(null)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [shortcutKey, setShortcutKey] = useState('k') // default ⌘K
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // Unknown until the settings are read, so recent documents are fetched once
  const [maxRecentDocs, setMaxRecentDocs] = useState<number | null>(null)

  // ── Read shortcut + recentDocsCount from settings ──────────────
  useEffect(() => {
    fetchSettings().then((data) => {
      setShortcutKey(paletteKey(data))
      setMaxRecentDocs(data?.commandPalette?.recentDocsCount ?? 10)
    })
  }, [])

  // ── Build search index on mount ──────────────────────────────────
  useEffect(() => {
    if (maxRecentDocs === null) return
    let mounted = true

    fetchCollections()
      .then(async (data) => {
        if (!mounted || !data) return

        const index: PaletteItem[] = []

        // Collections
        if (data.collections) {
          for (const col of data.collections as Array<{ slug: string; label: string }>) {
            if (col.slug.startsWith('payload-') || col.slug === 'dashboard-preferences') continue
            index.push({
              id: `col-${col.slug}`,
              label: col.label || formatLabel(col.slug),
              category: t('categoryCollections'),
              href: `/admin/collections/${col.slug}`,
              icon: '📁',
            })
            index.push({
              id: `new-${col.slug}`,
              label: t('newItem', { label: col.label || formatLabel(col.slug) }),
              category: t('categoryCreate'),
              href: `/admin/collections/${col.slug}/create`,
              icon: '➕',
            })
          }
        }

        // Globals
        if (data.globals) {
          for (const glob of data.globals as Array<{ slug: string; label: string }>) {
            index.push({
              id: `glob-${glob.slug}`,
              label: glob.label || formatLabel(glob.slug),
              category: t('categoryGlobals'),
              href: `/admin/globals/${glob.slug}`,
              icon: '⚙️',
            })
          }
        }

        // Built-in pages
        index.push(
          { id: 'dashboard', label: t('dashboard'), category: t('categoryPages'), href: '/admin', icon: '🏠' },
          { id: 'account', label: t('account'), category: t('categoryPages'), href: '/admin/account', icon: '👤' },
        )

        // Custom actions (validated)
        if (customActions) {
          for (const action of customActions) {
            if (action.href && action.href.startsWith('/')) {
              index.push({
                id: `action-${action.id}`,
                label: action.label,
                category: t('categoryActions'),
                href: action.href,
                icon: action.icon || '⚡',
                shortcut: action.shortcut,
              })
            }
          }
        }

        // Fetch recent docs
        try {
          const collections = (data.collections as Array<{ slug: string }>)
            .map((c) => c.slug)
            .filter((s) => !s.startsWith('payload-') && s !== 'dashboard-preferences')
            .slice(0, 4)
          const docsPerCollection = Math.ceil(maxRecentDocs / collections.length)
          let remaining = maxRecentDocs
          for (const slug of collections) {
            if (remaining <= 0) break
            const res = await fetch(
              `/api/${slug}?limit=${docsPerCollection}&depth=0&sort=-updatedAt&${RECENT_DOCS_SELECT}`,
              { credentials: 'include' },
            )
            if (!res.ok) continue
            const json = await res.json()
            for (const doc of (json.docs || []).slice(0, remaining)) {
              remaining--
              const title = doc.title || doc.name || doc.filename || doc.email || `#${doc.id}`
              index.push({
                id: `recent-${slug}-${doc.id}`,
                label: String(title),
                category: t('categoryRecent'),
                href: `/admin/collections/${slug}/${doc.id}`,
                icon: '📄',
              })
            }
          }
        } catch {
          // Non-critical
        }

        if (mounted) setItems(index)
      })
      .catch(() => {})

    return () => { mounted = false }
  }, [customActions, maxRecentDocs])

  // ── Keyboard shortcut (⌘K / Ctrl+K) ─────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === shortcutKey) {
        e.preventDefault()
        setOpen((prev) => !prev)
        setQuery('')
        setSelectedIndex(0)
      }
      if (e.key === 'Escape' && open) {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, shortcutKey])

  // ── Focus input when opened ──────────────────────────────────────
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open])

  // Containment and focus restoration only — Escape and the initial focus are
  // already handled above, so `autoFocus` is off to leave the search input the
  // opening target.
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogA11y({ containerRef: dialogRef, open, autoFocus: false })

  // ── Debounced full-text search ────────────────────────────────────
  useEffect(() => {
    // Cancel any pending timer
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current)
      searchTimerRef.current = null
    }

    // Clear results when query is too short
    if (query.length < 3) {
      setSearchResults([])
      setSearchLimit(null)
      setIsSearching(false)
      return
    }

    setIsSearching(true)

    searchTimerRef.current = setTimeout(() => {
      // Abort any in-flight request
      if (abortRef.current) abortRef.current.abort()
      const controller = new AbortController()
      abortRef.current = controller

      fetch(`/api/admin-ui-pro/search?q=${encodeURIComponent(query)}`, {
        credentials: 'include',
        signal: controller.signal,
      })
        .then((res) => {
          if (!res.ok) throw new Error('Search failed')
          return res.json()
        })
        .then((data: {
          results: Array<{ id: string; title: string; collection: string; href: string }>
          searched: number
          total: number
        }) => {
          if (controller.signal.aborted) return
          const mapped: PaletteItem[] = (data.results || []).map((r) => ({
            id: `search-${r.collection}-${r.id}`,
            label: r.title,
            category: t('searchResults'),
            href: r.href,
            icon: '🔎',
          }))
          setSearchResults(mapped)
          setSearchLimit(data.searched < data.total ? { searched: data.searched, total: data.total } : null)
          setIsSearching(false)
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return
          setSearchResults([])
          setSearchLimit(null)
          setIsSearching(false)
        })
    }, 300)

    return () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current)
        searchTimerRef.current = null
      }
    }
  }, [query])

  // ── Cleanup abort controller on unmount ──────────────────────────
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort()
    }
  }, [])

  // ── Filter items by query ────────────────────────────────────────
  // On opening, the recent documents come on top of the cap: with enough
  // collections it would otherwise leave none of them
  const isRecent = (item: PaletteItem) => item.id.startsWith('recent-')
  const staticFiltered = query.length === 0
    ? [...items.filter((item) => !isRecent(item)).slice(0, 20), ...items.filter(isRecent)]
    : items.filter((item) =>
        fuzzyMatch(query.toLowerCase(), item.label.toLowerCase()),
      ).slice(0, 20)

  // Merge: search results first, then static results
  const filtered = query.length === 0
    ? staticFiltered
    : [...searchResults, ...staticFiltered].slice(0, 25)

  // ── Keyboard navigation ──────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex((prev) => Math.min(prev + 1, filtered.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex((prev) => Math.max(prev - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const selected = filtered[selectedIndex]
        if (selected?.href) {
          window.location.href = selected.href
          setOpen(false)
        }
      }
    },
    [filtered, selectedIndex],
  )

  // ── Scroll selected item into view ───────────────────────────────
  useEffect(() => {
    if (listRef.current) {
      const el = listRef.current.querySelector(`[data-idx="${selectedIndex}"]`) as HTMLElement | null
      el?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  if (!open) return null

  // ── Build flat render list with category headers ─────────────────
  const renderItems: Array<{ type: 'header'; category: string } | { type: 'item'; item: PaletteItem; flatIndex: number }> = []
  let currentCategory = ''
  let fi = 0
  for (const item of filtered) {
    if (item.category !== currentCategory) {
      currentCategory = item.category
      renderItems.push({ type: 'header', category: currentCategory })
    }
    renderItems.push({ type: 'item', item, flatIndex: fi })
    fi++
  }

  // Portalled: `afterNavLinks` sits in the sidebar, which Payload leaves
  // transparent and inert while closed
  return createPortal(
    <>
      {/* Backdrop */}
      <div className="aup-palette-overlay" onClick={() => setOpen(false)} aria-hidden="true" />

      {/* Modal */}
      <div ref={dialogRef} className="aup-palette-dialog" role="dialog" aria-modal="true" aria-label="Command palette">
        {/* Search input */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px 20px', borderBottom: 'var(--aup-border-subtle)' }}>
          <span style={{ fontSize: '16px', opacity: 0.40 }}>🔍</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0) }}
            onKeyDown={handleKeyDown}
            aria-label={t('searchPlaceholder')}
            placeholder={t('searchPlaceholder')}
            style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: '16px', fontWeight: 500, color: 'var(--theme-text)' }}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="aup-kbd">ESC</kbd>
        </div>

        {/* Results */}
        <div ref={listRef} style={{ maxHeight: '360px', overflowY: 'auto', padding: '8px 0' }}>
          {/* Searching indicator */}
          {isSearching && (
            <div style={{
              padding: '6px 20px', fontSize: '12px', color: 'var(--theme-text)',
              opacity: 0.5, display: 'flex', alignItems: 'center', gap: '8px',
            }}>
              <span style={{
                display: 'inline-block', width: '12px', height: '12px',
                border: '2px solid var(--theme-text)', borderTopColor: 'transparent',
                borderRadius: '50%', animation: 'aup-spin 0.6s linear infinite',
                opacity: 0.4,
              }} />
              {t('searching')}
            </div>
          )}
          {filtered.length === 0 && !isSearching ? (
            <div style={{ padding: '2rem 20px', textAlign: 'center', color: 'var(--theme-text)', opacity: 0.4, fontSize: '14px' }}>
              {t('noResults', { query })}
            </div>
          ) : (
            renderItems.map((entry, i) => {
              if (entry.type === 'header') {
                return (
                  <div key={`h-${entry.category}-${i}`} style={{
                    fontSize: '11px', fontWeight: 600, letterSpacing: '0.07em',
                    textTransform: 'uppercase', color: 'var(--theme-text)', opacity: 0.35,
                    padding: '8px 20px 4px', marginTop: '4px',
                  }}>{entry.category}</div>
                )
              }
              const { item, flatIndex: idx } = entry
              const isSelected = idx === selectedIndex
              return (
                <a
                  key={`${item.id}-${idx}`}
                  href={item.href}
                  data-idx={idx}
                  className="aup-palette-item"
                  aria-selected={isSelected}
                  onClick={() => setOpen(false)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                >
                  <span className="aup-palette-item-icon">{item.icon}</span>
                  <span style={{ flex: 1, fontSize: '14px', fontWeight: 500, color: 'var(--theme-text)' }}>{item.label}</span>
                  {item.shortcut && <kbd className="aup-kbd" style={{ fontSize: '10px' }}>{item.shortcut}</kbd>}
                </a>
              )
            })
          )}
        </div>

        {searchLimit && (
          <div role="status" style={{ padding: '8px 20px', fontSize: '12px', color: 'var(--theme-text)', opacity: 0.6, borderTop: 'var(--aup-border-subtle)' }}>
            {t('searchLimited', searchLimit)}
          </div>
        )}

        {/* Footer */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '16px',
          padding: '10px 20px', borderTop: 'var(--aup-border-subtle)',
          fontSize: '11px', color: 'var(--theme-text)', opacity: 0.35,
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><kbd className="aup-kbd">↑↓</kbd> {t('navigate')}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><kbd className="aup-kbd">↵</kbd> {t('open')}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><kbd className="aup-kbd">esc</kbd> {t('close')}</span>
        </div>
      </div>
    </>,
    document.body,
  )
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatLabel(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Simple fuzzy match — checks if all query chars appear in order */
function fuzzyMatch(query: string, text: string): boolean {
  let qi = 0
  for (let ti = 0; ti < text.length && qi < query.length; ti++) {
    if (text[ti] === query[qi]) qi++
  }
  return qi === query.length
}

// Old inline styles removed — using CSS classes from tokens.ts
