'use client'

import React from 'react'
// @ts-ignore — @payloadcms/ui is a peer dependency
import { useField } from '@payloadcms/ui'
import { withAupErrorBoundary } from '../../utils/ErrorBoundary.js'
import { imageUrlOf, relatedRefs, useRelatedDoc, type DocRef } from './relatedDocs.js'

/**
 * Image preview field — shows a large inline preview for upload/relationship fields
 * that point to media. Renders below the default field component.
 */
const ImagePreviewFieldInner: React.FC<{
  path: string
  field: { relationTo?: string | string[] }
}> = ({ path, field }) => {
  const { value } = useField<unknown>({ path })

  // Without `relationTo` the value is the address of the image itself.
  if (!field?.relationTo) return <Preview doc={value} />

  // The form state holds ids, never documents: each one has to be loaded.
  return (
    <>
      {relatedRefs(value, field.relationTo).map(({ collection, id }) => (
        <RelatedPreview key={`${collection}:${id}`} collection={collection} id={id} />
      ))}
    </>
  )
}

const RelatedPreview: React.FC<DocRef> = ({ collection, id }) => (
  <Preview doc={useRelatedDoc(collection, id)} />
)

const Preview: React.FC<{ doc: unknown }> = ({ doc }) => {
  const url = imageUrlOf(doc)
  if (!url) return null

  return (
    <div style={containerStyle}>
      <img
        src={url}
        alt=""
        style={imgStyle}
        loading="lazy"
      />
    </div>
  )
}

const containerStyle: React.CSSProperties = {
  marginTop: '0.5rem',
  borderRadius: 'var(--style-radius-m, 8px)',
  overflow: 'hidden',
  border: '1px solid var(--theme-elevation-150)',
  maxWidth: '300px',
}

const imgStyle: React.CSSProperties = {
  width: '100%',
  height: 'auto',
  display: 'block',
  maxHeight: '200px',
  objectFit: 'cover',
}

/** Exported through the boundary: Payload mounts this straight from the
  * import map, so the module itself is the only place a boundary fits. */
export const ImagePreviewField = withAupErrorBoundary(ImagePreviewFieldInner, 'ImagePreviewField')
