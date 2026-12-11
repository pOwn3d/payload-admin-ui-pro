'use client'

import React from 'react'
// @ts-ignore — @payloadcms/ui is a peer dependency
import { useField } from '@payloadcms/ui'
import { withAupErrorBoundary } from '../../utils/ErrorBoundary.js'
import { imageUrlOf, relatedRefs, useRelatedDoc, type DocRef } from './relatedDocs.js'

/**
 * Relation card field — shows a visual card preview for relationship fields.
 * Displays the related doc's title and image (if available).
 * Renders as an enhancement below the default relationship field.
 */
const RelationCardFieldInner: React.FC<{
  path: string
  field: {
    label?: string | Record<string, string>
    relationTo?: string | string[]
  }
}> = ({ path, field }) => {
  const { value } = useField<unknown>({ path })

  return (
    <>
      {relatedRefs(value, field.relationTo).map(({ collection, id }) => (
        <RelationCard key={`${collection}:${id}`} collection={collection} id={id} />
      ))}
    </>
  )
}

const RelationCard: React.FC<DocRef> = ({ collection, id }) => {
  const doc = useRelatedDoc(collection, id)
  if (!doc) return null

  const title = doc.title || doc.name || doc.filename || doc.email || `#${doc.id}`
  const imageUrl = imageUrlOf(doc)

  return (
    <a href={`/admin/collections/${collection}/${doc.id}`} style={cardStyle}>
      {imageUrl && (
        <img src={imageUrl} alt="" style={imgStyle} loading="lazy" />
      )}
      <div style={contentStyle}>
        <span style={titleStyle}>{String(title)}</span>
        <span style={collectionStyle}>{collection}</span>
      </div>
      <span style={arrowStyle}>→</span>
    </a>
  )
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.75rem',
  marginTop: '0.5rem',
  padding: '0.625rem 0.75rem',
  borderRadius: 'var(--style-radius-m, 8px)',
  border: '1px solid var(--theme-elevation-150)',
  backgroundColor: 'var(--theme-elevation-50)',
  textDecoration: 'none',
  transition: 'background-color 0.15s ease',
}

const imgStyle: React.CSSProperties = {
  width: '40px',
  height: '40px',
  borderRadius: 'var(--style-radius-s, 4px)',
  objectFit: 'cover',
  flexShrink: 0,
}

const contentStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
}

const titleStyle: React.CSSProperties = {
  fontSize: '0.8125rem',
  fontWeight: 600,
  color: 'var(--theme-text)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const collectionStyle: React.CSSProperties = {
  fontSize: '0.6875rem',
  color: 'var(--theme-elevation-400)',
}

const arrowStyle: React.CSSProperties = {
  fontSize: '1rem',
  color: 'var(--theme-elevation-400)',
  flexShrink: 0,
}

/** Exported through the boundary: Payload mounts this straight from the
  * import map, so the module itself is the only place a boundary fits. */
export const RelationCardField = withAupErrorBoundary(RelationCardFieldInner, 'RelationCardField')
