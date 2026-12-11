'use client'

import React, { useCallback, useMemo, useState } from 'react'
import type { ListViewComponentProps } from './types.js'
import { useAupT } from '../../utils/useTranslation.js'
import { patchDoc, type PatchOutcome } from './patchDoc.js'
import { readPath } from './listQuery.js'

type DragState = { docId: string; fromDay: number } | null

/** Payload's own timestamps: shown on the calendar, never written by it. */
const READ_ONLY_DATE_FIELDS = ['createdAt', 'updatedAt']

const DAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * Calendar list view — displays documents in a monthly calendar grid.
 * Maps documents to days based on their date field. Dragging a card writes that
 * field; without one the grid shows `createdAt` and is read-only.
 */
export const CalendarListView: React.FC<ListViewComponentProps> = ({
  collection,
  docs,
  loading,
  cardConfig,
  calendarConfig,
  onRefresh,
  month: shownMonth,
  onMonthChange,
}) => {
  const t = useAupT()
  const today = new Date()
  const [ownMonth, setOwnMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const current = shownMonth ?? ownMonth
  const year = current.getFullYear()
  const month = current.getMonth()
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const showMonth = useCallback((next: Date) => {
    setExpanded(new Set())
    setOwnMonth(next)
    onMonthChange?.(next)
  }, [onMonthChange])

  const dateField = calendarConfig?.dateField || cardConfig?.subtitleField || 'createdAt'
  const titleField = calendarConfig?.titleField || cardConfig?.titleField || 'title'
  // A nested date is shown but not written: a flat `a.b` key is not that field.
  const canMove =
    !calendarConfig?.readOnly && !READ_ONLY_DATE_FIELDS.includes(dateField) && !dateField.includes('.')
  const [outcome, setOutcome] = useState<PatchOutcome | null>(null)
  const [dragState, setDragState] = useState<DragState>(null)
  const [updating, setUpdating] = useState<string | null>(null)

  // Build a map of day -> docs
  const docsByDay = useMemo(() => {
    const map = new Map<number, typeof docs>()
    for (const doc of docs) {
      const dateVal = readPath(doc, dateField) || doc.createdAt || doc.publishedAt
      if (!dateVal || typeof dateVal !== 'string') continue
      const d = new Date(dateVal)
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate()
        if (!map.has(day)) map.set(day, [])
        map.get(day)!.push(doc)
      }
    }
    return map
  }, [docs, year, month, dateField])

  // Calendar grid data
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const daysInMonth = lastDay.getDate()
  // Monday=0 to Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7

  const goToPrev = useCallback(() => showMonth(new Date(year, month - 1, 1)), [showMonth, year, month])
  const goToNext = useCallback(() => showMonth(new Date(year, month + 1, 1)), [showMonth, year, month])
  const goToToday = useCallback(() => {
    const now = new Date()
    showMonth(new Date(now.getFullYear(), now.getMonth(), 1))
  }, [showMonth])

  const handleDragStart = useCallback((docId: string, fromDay: number) => {
    setDragState({ docId, fromDay })
  }, [])

  const handleDrop = useCallback(async (toDay: number) => {
    if (!canMove || !dragState || dragState.fromDay === toDay) { setDragState(null); return }

    // Move the day only: the time of the existing value is part of the data.
    const current = docs.find((d) => String(d.id) === dragState.docId)?.[dateField]
    const newDate = typeof current === 'string' && current ? new Date(current) : new Date(year, month, 1, 12)
    newDate.setFullYear(year, month, toDay)
    setUpdating(dragState.docId)
    setDragState(null)
    setOutcome(null)

    setOutcome(await patchDoc(collection, dragState.docId, { [dateField]: newDate.toISOString() }))
    setUpdating(null)
    onRefresh?.()
  }, [canMove, dragState, docs, year, month, collection, dateField, onRefresh])

  // Build cells: empty + days
  const cells: Array<{ day: number | null }> = []
  for (let i = 0; i < startOffset; i++) cells.push({ day: null })
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d })

  const isToday = (day: number) =>
    day === today.getDate() && month === today.getMonth() && year === today.getFullYear()

  return (
    <div className="aup-calendar-view">
      {/* Header */}
      <div style={headerStyle}>
        <button onClick={goToPrev} type="button" style={navBtnStyle} title={t('calendarPrev')}>‹</button>
        <div style={monthLabelStyle}>
          {MONTHS_EN[month]} {year}
        </div>
        <button onClick={goToToday} type="button" style={todayBtnStyle}>{t('calendarToday')}</button>
        <button onClick={goToNext} type="button" style={navBtnStyle} title={t('calendarNext')}>›</button>
      </div>

      {outcome === 'failed' && <div role="alert" style={errorStyle}>{t('calendarMoveFailed')}</div>}
      {outcome === 'draft' && <div role="status" style={noticeStyle}>{t('savedAsDraft')}</div>}
      {!canMove && <div style={hintStyle}>{t('calendarReadOnly')}</div>}
      {loading && <div style={loadingStyle}>{t('loading')}</div>}

      {/* Day headers */}
      <div className="aup-calendar-grid" style={gridStyle}>
        {DAYS_EN.map((d) => (
          <div key={d} className="aup-calendar-dayheader" style={dayHeaderStyle}>{d}</div>
        ))}

        {/* Calendar cells */}
        {cells.map((cell, i) => {
          if (cell.day === null) {
            return <div key={`empty-${i}`} className="aup-calendar-empty" style={emptyCellStyle} />
          }
          const dayDocs = docsByDay.get(cell.day) || []
          const todayClass = isToday(cell.day)

          return (
            <div
              key={cell.day}
              className="aup-calendar-cell"
              style={{
                ...cellStyle,
                ...(todayClass ? todayCellStyle : {}),
                ...(dragState ? { outline: '2px dashed var(--aup-accent-border)' } : {}),
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => cell.day != null && handleDrop(cell.day)}
            >
              <div style={{
                ...dayNumberStyle,
                ...(todayClass ? todayNumberStyle : {}),
              }}>
                {cell.day}
              </div>
              <div style={docsContainerStyle}>
                {(expanded.has(cell.day) ? dayDocs : dayDocs.slice(0, 3)).map((doc) => {
                  const title = (doc[titleField] as string) || `#${doc.id}`
                  const isUpdating = updating === String(doc.id)
                  return (
                    <a
                      key={doc.id}
                      href={`/admin/collections/${collection}/${doc.id}`}
                      style={{ ...docPillStyle, opacity: isUpdating ? 0.4 : 1, cursor: canMove ? 'grab' : 'pointer' }}
                      title={title}
                      draggable={canMove}
                      onDragStart={(e) => { e.stopPropagation(); canMove && cell.day != null && handleDragStart(String(doc.id), cell.day) }}
                      onDragEnd={() => setDragState(null)}
                    >
                      {title.length > 20 ? title.substring(0, 20) + '...' : title}
                    </a>
                  )
                })}
                {dayDocs.length > 3 && (
                  <button
                    type="button"
                    style={moreStyle}
                    aria-expanded={expanded.has(cell.day)}
                    onClick={() => {
                      const next = new Set(expanded)
                      if (!next.delete(cell.day!)) next.add(cell.day!)
                      setExpanded(next)
                    }}
                  >
                    {expanded.has(cell.day) ? '−' : `+${dayDocs.length - 3}`}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Styles ─────────────────────────────────────────────────────────────────

const headerStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: '12px',
  marginBottom: '12px',
}

const monthLabelStyle: React.CSSProperties = {
  flex: 1, fontSize: '16px', fontWeight: 700,
  color: 'var(--theme-text)', textAlign: 'center',
}

const navBtnStyle: React.CSSProperties = {
  width: '32px', height: '32px', borderRadius: '8px',
  border: '1px solid var(--theme-elevation-200)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  fontSize: '18px', cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}

const todayBtnStyle: React.CSSProperties = {
  padding: '4px 12px', borderRadius: '6px',
  border: '1px solid var(--aup-accent-border)',
  background: 'var(--aup-accent-subtle)',
  color: 'var(--aup-accent)',
  fontSize: '12px', fontWeight: 600, cursor: 'pointer',
}

const gridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(7, 1fr)',
  gap: '1px',
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: '12px',
  overflow: 'hidden',
  backgroundColor: 'var(--theme-elevation-150)',
}

const dayHeaderStyle: React.CSSProperties = {
  padding: '8px', textAlign: 'center',
  fontSize: '11px', fontWeight: 700,
  textTransform: 'uppercase', letterSpacing: '0.05em',
  color: 'var(--theme-elevation-500)',
  backgroundColor: 'var(--theme-elevation-50)',
}

const emptyCellStyle: React.CSSProperties = {
  minHeight: '100px',
  backgroundColor: 'var(--theme-elevation-50)',
}

const cellStyle: React.CSSProperties = {
  minHeight: '100px',
  padding: '4px',
  backgroundColor: 'var(--theme-elevation-0)',
  display: 'flex', flexDirection: 'column',
}

const todayCellStyle: React.CSSProperties = {
  backgroundColor: 'var(--aup-accent-subtle)',
}

const dayNumberStyle: React.CSSProperties = {
  fontSize: '12px', fontWeight: 600,
  color: 'var(--theme-elevation-500)',
  padding: '4px 6px',
  lineHeight: 1,
}

const todayNumberStyle: React.CSSProperties = {
  color: '#fff',
  backgroundColor: 'var(--aup-accent)',
  borderRadius: '50%',
  width: '24px', height: '24px',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}

const docsContainerStyle: React.CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column', gap: '2px',
  overflow: 'hidden',
}

const docPillStyle: React.CSSProperties = {
  padding: '2px 6px', borderRadius: '4px',
  fontSize: '10px', fontWeight: 500, lineHeight: 1.4,
  backgroundColor: 'var(--aup-accent-subtle)',
  color: 'var(--aup-accent)',
  textDecoration: 'none',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
}

const moreStyle: React.CSSProperties = {
  background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
  fontSize: '10px', color: 'var(--theme-elevation-400)',
  padding: '1px 6px',
}

const errorStyle: React.CSSProperties = {
  marginBottom: '8px', padding: '8px 12px', borderRadius: '6px',
  border: '1px solid var(--theme-error-500)',
  color: 'var(--theme-text)', fontSize: '13px',
}

const noticeStyle: React.CSSProperties = {
  ...errorStyle,
  border: '1px solid var(--theme-warning-500)',
}

const hintStyle: React.CSSProperties = {
  marginBottom: '8px', fontSize: '12px',
  color: 'var(--theme-elevation-500)',
}

const loadingStyle: React.CSSProperties = {
  padding: '2rem', textAlign: 'center',
  color: 'var(--theme-elevation-500)',
}
