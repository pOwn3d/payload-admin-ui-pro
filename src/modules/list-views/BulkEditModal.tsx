'use client'

import React, { useCallback, useRef, useState } from 'react'
import { useAupT } from '../../utils/useTranslation.js'
import { useDialogA11y } from '../../utils/dialogA11y.js'
import { patchDoc } from './patchDoc.js'

interface BulkEditModalProps {
  collection: string
  selectedIds: string[]
  onClose: () => void
  onComplete: () => void
}

interface FieldEdit {
  field: string
  value: string
}

/**
 * Modal for bulk editing multiple fields across selected documents.
 * Allows adding multiple field/value pairs and applies them via PATCH.
 */
export const BulkEditModal: React.FC<BulkEditModalProps> = ({
  collection,
  selectedIds,
  onClose,
  onComplete,
}) => {
  const t = useAupT()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [fields, setFields] = useState<FieldEdit[]>([{ field: '', value: '' }])
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ success: number; drafted: number; failed: number } | null>(null)

  // A draft notice keeps the dialog open: closing it then completes the action
  const close = useCallback(() => {
    if (result?.drafted && result.failed === 0) onComplete()
    onClose()
  }, [result, onComplete, onClose])
  useDialogA11y({ containerRef: dialogRef, open: true, onClose: close })

  const addField = useCallback(() => {
    setFields((prev) => [...prev, { field: '', value: '' }])
  }, [])

  const removeField = useCallback((index: number) => {
    setFields((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const updateField = useCallback((index: number, key: 'field' | 'value', val: string) => {
    setFields((prev) => prev.map((f, i) => i === index ? { ...f, [key]: val } : f))
  }, [])

  const handleApply = useCallback(async () => {
    const validFields = fields.filter((f) => f.field.trim())
    if (validFields.length === 0) return

    setLoading(true)
    let success = 0
    let drafted = 0
    let failed = 0

    // Build the patch body
    const body: Record<string, string> = {}
    for (const f of validFields) {
      body[f.field.trim()] = f.value
    }

    // Apply to each document
    for (const id of selectedIds) {
      const outcome = await patchDoc(collection, id, body)
      if (outcome === 'failed') failed++
      else success++
      if (outcome === 'draft') drafted++
    }

    setResult({ success, drafted, failed })
    setLoading(false)

    if (failed === 0 && drafted === 0) {
      setTimeout(() => { onComplete(); onClose() }, 1000)
    }
  }, [fields, selectedIds, collection, onComplete, onClose])

  return (
    <>
      {/* Backdrop */}
      <div style={overlayStyle} onClick={close} aria-hidden="true" />

      {/* Modal */}
      <div ref={dialogRef} style={modalStyle} role="dialog" aria-modal="true" aria-label={t('bulkEditTitle')}>
        <h3 style={titleStyle}>
          {t('bulkEditTitle')} — {selectedIds.length} document{selectedIds.length !== 1 ? 's' : ''}
        </h3>

        <div style={fieldsContainerStyle}>
          {fields.map((f, i) => (
            <div key={i} style={fieldRowStyle}>
              <input
                value={f.field}
                onChange={(e) => updateField(i, 'field', e.target.value)}
                aria-label={t('fieldName')}
                placeholder={t('fieldName')}
                style={inputStyle}
              />
              <input
                value={f.value}
                onChange={(e) => updateField(i, 'value', e.target.value)}
                aria-label={t('fieldValue')}
                placeholder={t('fieldValue')}
                style={{ ...inputStyle, flex: 2 }}
              />
              {fields.length > 1 && (
                <button onClick={() => removeField(i)} type="button" style={removeFieldBtnStyle}>×</button>
              )}
            </div>
          ))}
          <button onClick={addField} type="button" style={addFieldBtnStyle}>
            + {t('addField')}
          </button>
        </div>

        {result && (
          <div style={{
            ...resultStyle,
            background: result.failed === 0 ? 'var(--aup-green-subtle)' : 'var(--aup-amber-subtle)',
            color: result.failed === 0 ? 'var(--aup-green)' : 'var(--aup-amber)',
          }}>
            {result.success} {t('bulkEditSuccess')}{result.failed > 0 ? `, ${result.failed} ${t('bulkEditFailed')}` : ''}
          </div>
        )}

        {!!result?.drafted && (
          <div role="status" style={draftNoticeStyle}>
            {t('bulkSavedAsDraft', { count: String(result.drafted) })}
          </div>
        )}

        <div style={actionsStyle}>
          <button onClick={close} type="button" style={cancelBtnStyle}>{t('close')}</button>
          <button
            onClick={handleApply}
            type="button"
            disabled={loading || fields.every((f) => !f.field.trim())}
            style={{
              ...applyBtnStyle,
              opacity: loading ? 0.5 : 1,
            }}
          >
            {loading ? '...' : t('applyBulkEdit')}
          </button>
        </div>
      </div>
    </>
  )
}

const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0,
  background: 'hsl(220 40% 10% / 0.40)',
  backdropFilter: 'blur(4px)',
  zIndex: 99998,
}

const modalStyle: React.CSSProperties = {
  position: 'fixed', top: '50%', left: '50%',
  transform: 'translate(-50%, -50%)',
  width: 'min(520px, calc(100vw - 32px))',
  background: 'var(--theme-elevation-50)',
  borderRadius: '16px',
  border: 'var(--aup-border-subtle)',
  boxShadow: 'var(--aup-shadow-4)',
  padding: '24px',
  zIndex: 99999,
}

const titleStyle: React.CSSProperties = {
  margin: '0 0 16px', fontSize: '16px', fontWeight: 700, color: 'var(--theme-text)',
}

const fieldsContainerStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px',
}

const fieldRowStyle: React.CSSProperties = {
  display: 'flex', gap: '8px', alignItems: 'center',
}

const inputStyle: React.CSSProperties = {
  flex: 1, padding: '8px 12px', borderRadius: '8px',
  border: '1px solid var(--theme-elevation-200)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  fontSize: '13px', outline: 'none',
}

const removeFieldBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none',
  color: 'var(--aup-red)', fontSize: '18px', cursor: 'pointer', padding: '4px 8px',
}

const addFieldBtnStyle: React.CSSProperties = {
  background: 'none', border: 'none',
  color: 'var(--aup-accent)', fontSize: '13px', fontWeight: 600,
  cursor: 'pointer', textAlign: 'left', padding: '4px 0',
}

const resultStyle: React.CSSProperties = {
  padding: '10px 14px', borderRadius: '8px',
  fontSize: '13px', fontWeight: 600, marginBottom: '12px',
}

const draftNoticeStyle: React.CSSProperties = {
  ...resultStyle,
  border: '1px solid var(--theme-warning-500)',
  color: 'var(--theme-text)',
}

const actionsStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'flex-end', gap: '8px',
}

const cancelBtnStyle: React.CSSProperties = {
  padding: '8px 16px', borderRadius: '8px',
  border: '1px solid var(--theme-elevation-200)',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
  fontSize: '13px', fontWeight: 500, cursor: 'pointer',
}

const applyBtnStyle: React.CSSProperties = {
  padding: '8px 20px', borderRadius: '8px',
  border: 'none', background: 'var(--aup-accent)',
  color: '#fff',
  fontSize: '13px', fontWeight: 600, cursor: 'pointer',
}
