'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import type { ViewMode, DocItem } from './types.js'
import { getCachedViewMode, setCachedViewMode, loadCachedViewPrefs } from './types.js'
import { ViewSwitcher } from './ViewSwitcher.js'
import { CardListView } from './CardListView.js'
import { GalleryListView } from './GalleryListView.js'
import { KanbanListView } from './KanbanListView.js'
import { CalendarListView } from './CalendarListView.js'
import { SavedViews } from './SavedViews.js'
import { ExportButton } from './ExportButton.js'
import { andWhere, fetchEvery, fetchList, monthWhere, selectOf, type Where } from './listQuery.js'
import { useAupT } from '../../utils/useTranslation.js'

/** Documents per page, and per kanban column before "load more". */
const PAGE_SIZE = 20

/** Bucket of the kanban documents whose status is none of the columns. */
const OTHERS = '__others'

interface CustomListViewProps {
  /** Collection slug */
  collection: string
  /** Available view modes for this collection */
  availableViews: ViewMode[]
  /** Default view mode */
  defaultView: ViewMode
  /** Card config */
  cardConfig?: {
    imageField?: string
    titleField?: string
    subtitleField?: string
    statusField?: string
  }
  /** Kanban config */
  kanbanConfig?: {
    statusField: string
    columns?: string[]
  }
  /** Calendar config */
  calendarConfig?: {
    dateField: string
    readOnly?: boolean
    titleField?: string
  }
  /** Filter of the list, search included */
  where?: Where
  /** Sort of the list */
  sort?: string
  /** Whether the collection has `createdAt` / `updatedAt` */
  timestamps?: boolean
}

/**
 * Custom list view wrapper.
 * Shows a ViewSwitcher toolbar and renders the selected view mode.
 * When in 'table' mode, renders nothing (lets Payload's default list through).
 *
 * Injected via beforeListTable on target collections.
 */
export const CustomListView: React.FC<CustomListViewProps> = ({
  collection,
  availableViews,
  defaultView,
  cardConfig,
  kanbanConfig,
  calendarConfig,
  where,
  sort,
  timestamps,
}) => {
  const t = useAupT()
  // Load cached preferences synchronously before first render
  const [initialized] = useState(() => {
    loadCachedViewPrefs()
    return true
  })

  const cached = initialized ? getCachedViewMode(collection) : undefined
  const [mode, setMode] = useState<ViewMode>(cached || defaultView)
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))

  // A page number belongs to one filter and sort: another one starts over.
  const filterKey = JSON.stringify([where, sort])
  const [paging, setPaging] = useState({ filterKey, page: 1, columns: {} as Record<string, number> })
  const { page, columns: columnPages } =
    paging.filterKey === filterKey ? paging : { page: 1, columns: {} as Record<string, number> }

  const [data, setData] = useState<{
    key: string
    docs: DocItem[]
    totalDocs: number
    columnInfo?: Record<string, { total: number; more: boolean }>
    failed?: boolean
  }>({ key: '', docs: [], totalDocs: 0 })

  // What is on screen; "load more" and a refresh keep it while they fetch.
  const viewKey = JSON.stringify([
    collection,
    mode,
    filterKey,
    mode === 'calendar' ? month.getTime() : mode === 'kanban' ? null : page,
  ])
  const request = useRef(0)

  const fetchDocs = useCallback(async () => {
    if (mode === 'table') return
    const id = ++request.current
    const list = { where, sort: sort || (timestamps === false ? undefined : '-updatedAt') }
    const dateField = calendarConfig?.dateField || cardConfig?.subtitleField || 'createdAt'
    const titleFields = ['title', 'name', 'subject']

    try {
      let next: Omit<typeof data, 'key'>
      if (mode === 'calendar') {
        next = await fetchEvery(collection, {
          ...list,
          where: andWhere(where, monthWhere(dateField, month, timestamps)),
          depth: 0,
          select: selectOf([
            calendarConfig?.titleField || cardConfig?.titleField || 'title',
            dateField,
            'createdAt',
            'publishedAt',
          ]),
        })
      } else if (mode === 'kanban') {
        const field = kanbanConfig?.statusField || '_status'
        const columns = kanbanConfig?.columns
        const query = { ...list, depth: 0, select: selectOf([...titleFields, field, 'updatedAt']) }
        if (!columns) {
          next = await fetchEvery(collection, query)
        } else {
          const buckets: Array<[string, Where]> = [
            ...columns.map((column): [string, Where] => [column, { [field]: { equals: column } }]),
            [OTHERS, { or: [{ [field]: { exists: false } }, { [field]: { not_in: columns } }] }],
          ]
          const results = await Promise.all(
            buckets.map(([column, condition]) =>
              fetchList(collection, {
                ...query,
                where: andWhere(where, condition),
                limit: PAGE_SIZE * (columnPages[column] ?? 1),
              }),
            ),
          )
          next = {
            docs: results.flatMap((r) => r.docs),
            totalDocs: results.reduce((sum, r) => sum + r.totalDocs, 0),
            columnInfo: Object.fromEntries(
              buckets.map(([column], i) => [
                column,
                { total: results[i]!.totalDocs, more: results[i]!.hasNextPage },
              ]),
            ),
          }
        }
      } else {
        next = await fetchList(collection, {
          ...list,
          limit: PAGE_SIZE,
          page,
          depth: mode === 'cards' ? 1 : 0,
        })
      }
      if (id === request.current) setData({ ...next, key: viewKey })
    } catch {
      // Same view: keep what is shown. Another one: its documents are not these.
      if (id === request.current) {
        setData((previous) =>
          previous.key === viewKey ? previous : { key: viewKey, docs: [], totalDocs: 0, failed: true },
        )
      }
    }
    // `where`, `sort`, `month` and `page` are all part of viewKey.
  }, [viewKey, JSON.stringify(columnPages)])

  useEffect(() => {
    fetchDocs()
  }, [fetchDocs])

  const loading = data.key !== viewKey
  const docs = loading ? [] : data.docs
  const totalDocs = loading ? 0 : data.totalDocs

  // Handle view mode change
  const handleModeChange = useCallback(
    (newMode: ViewMode) => {
      setMode(newMode)
      setCachedViewMode(collection, newMode)
      setPaging({ filterKey, page: 1, columns: {} })
    },
    [collection, filterKey],
  )

  // The list views also call this with the current page to refresh it.
  const handlePageChange = useCallback(
    (newPage: number) => {
      if (newPage === page) fetchDocs()
      else setPaging({ filterKey, page: newPage, columns: columnPages })
    },
    [page, filterKey, columnPages, fetchDocs],
  )

  const handleLoadMore = useCallback(
    (column: string) => {
      const bucket = kanbanConfig?.columns?.includes(column) ? column : OTHERS
      setPaging({ filterKey, page, columns: { ...columnPages, [bucket]: (columnPages[bucket] ?? 1) + 1 } })
    },
    [kanbanConfig, filterKey, page, columnPages],
  )

  // If table mode, only show the switcher (the default Payload table renders below)
  if (mode === 'table') {
    return (
      <div style={toolbarStyle}>
        <ViewSwitcher
          current={mode}
          available={availableViews}
          onChange={handleModeChange}
        />
        <SavedViews collection={collection} currentViewMode={mode} />
      </div>
    )
  }

  // Shared props for all list view components
  const viewProps = {
    collection,
    docs,
    totalDocs,
    page,
    limit: PAGE_SIZE,
    loading,
    onPageChange: handlePageChange,
    cardConfig,
    kanbanConfig,
  }

  return (
    <div>
      {/* Toolbar */}
      <div style={toolbarStyle}>
        <ViewSwitcher
          current={mode}
          available={availableViews}
          onChange={handleModeChange}
        />
        <SavedViews collection={collection} currentViewMode={mode} />
        <span style={{ ...countStyle, marginLeft: 'auto' }}>
          {totalDocs} document{totalDocs !== 1 ? 's' : ''}
        </span>
        <ExportButton collection={collection} totalDocs={totalDocs} where={where} sort={sort} />
      </div>

      {data.failed && !loading && <div role="alert" style={noticeStyle}>{t('listLoadFailed')}</div>}
      {(mode === 'calendar' || (mode === 'kanban' && !data.columnInfo)) && totalDocs > docs.length && (
        <div role="status" style={noticeStyle}>
          {t('listTruncated', { shown: String(docs.length), count: String(totalDocs) })}
        </div>
      )}

      {/* Active view */}
      {mode === 'cards' && <CardListView {...viewProps} />}
      {mode === 'gallery' && <GalleryListView {...viewProps} />}
      {mode === 'kanban' && (
        <KanbanListView
          {...viewProps}
          columnInfo={loading ? undefined : data.columnInfo}
          onLoadMore={handleLoadMore}
          onRefresh={fetchDocs}
        />
      )}
      {mode === 'calendar' && (
        <CalendarListView
          {...viewProps}
          calendarConfig={calendarConfig}
          month={month}
          onMonthChange={setMonth}
          onRefresh={fetchDocs}
        />
      )}

      {/* Hide the default Payload table when not in table mode */}
      {/* The search and filter controls stay: these views follow them. */}
      <style>{`
        .collection-list__table,
        .collection-list .page-controls,
        .collection-list .table {
          display: none !important;
        }
      `}</style>
    </div>
  )
}

const toolbarStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.75rem',
  padding: '0.5rem 0',
  marginBottom: '0.25rem',
  flexWrap: 'wrap',
}

const noticeStyle: React.CSSProperties = {
  padding: '8px 12px',
  marginBottom: '8px',
  borderRadius: '6px',
  border: '1px solid var(--theme-warning-500)',
  color: 'var(--theme-text)',
  fontSize: '13px',
}

const countStyle: React.CSSProperties = {
  fontSize: '0.8125rem',
  color: 'var(--theme-elevation-500)',
}
