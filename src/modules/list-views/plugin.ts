import type { CollectionConfig, Config, Field } from 'payload'
import type { ListViewsModuleConfig, AdminUiProConfig, CollectionViewConfig } from '../../types.js'
import type { ViewMode } from './types.js'

/**
 * List views sub-module.
 * Adds alternative view modes (cards, gallery, kanban) to configured collections.
 *
 * For each collection:
 * - Injects a CustomListView component via beforeListTable
 * - The component renders a ViewSwitcher toolbar and the selected view
 * - Table mode passes through to Payload's default list view
 *
 * Auto-detection:
 * - Collections with upload fields → gallery view available
 * - Collections with a 'status' or '_status' select field → kanban view available
 * - All collections → cards view available
 */
export function listViewsModule(
  moduleConfig: ListViewsModuleConfig | undefined,
  pluginConfig: AdminUiProConfig,
) {
  return (incomingConfig: Config): Config => {
    const config = { ...incomingConfig }
    const collections = config.collections || []
    const collectionConfigs = moduleConfig?.collections || {}
    const autoDetect = moduleConfig?.autoDetect !== false

    // Build config map for the client-side registry
    const listViewsConfigMap: Record<string, object> = {}

    config.collections = collections.map((col) => {
      // Skip hidden and plugin collections
      if (col.admin?.hidden) return col
      if (col.slug === 'dashboard-preferences') return col

      // Get explicit config or auto-detect
      let viewConfig: CollectionViewConfig | undefined = collectionConfigs[col.slug]

      if (!viewConfig && autoDetect) {
        viewConfig = autoDetectViews(col)
      }

      if (!viewConfig || viewConfig.views.length <= 1) return col

      const calendarConfig = viewConfig.views.includes('calendar')
        ? resolveCalendarConfig(col, viewConfig)
        : undefined

      const kanbanConfig = viewConfig.views.includes('kanban')
        ? resolveKanbanConfig(col, viewConfig)
        : viewConfig.kanbanConfig

      // Inject the CustomListView into beforeListTable
      const modifiedCol = { ...col }
      modifiedCol.admin = { ...modifiedCol.admin }
      modifiedCol.admin.components = { ...modifiedCol.admin?.components }

      // Use admin.custom to pass config to the client component
      modifiedCol.admin.custom = {
        ...modifiedCol.admin.custom,
        listViews: {
          availableViews: viewConfig.views,
          defaultView: viewConfig.defaultView || viewConfig.views[0],
          cardConfig: viewConfig.cardConfig,
          kanbanConfig,
          calendarConfig,
        },
      }

      // Store in the config map for the initializer
      listViewsConfigMap[col.slug] = {
        availableViews: viewConfig.views,
        defaultView: viewConfig.defaultView || viewConfig.views[0],
        cardConfig: viewConfig.cardConfig,
        kanbanConfig,
        calendarConfig,
      }

      // Register the list view component replacement
      // We use beforeListTable to inject our toolbar + views above the table
      const beforeListTable = modifiedCol.admin.components.beforeListTable || []
      modifiedCol.admin.components.beforeListTable = [
        ...(Array.isArray(beforeListTable) ? beforeListTable : [beforeListTable]),
        '@consilioweb/payload-admin-ui-pro/client#CustomListViewWrapper',
      ]

      return modifiedCol
    })

    // Inject the ListViewsInitializer + ConfigBridge into afterNavLinks
    // so they run on every admin page and populate the registry
    config.admin = { ...config.admin }
    config.admin.components = { ...config.admin.components }

    const existingAfterNav = config.admin.components.afterNavLinks || []
    config.admin.components.afterNavLinks = [
      ...(Array.isArray(existingAfterNav) ? existingAfterNav : [existingAfterNav]),
      '@consilioweb/payload-admin-ui-pro/client#ListViewsInitializer',
      {
        path: '@consilioweb/payload-admin-ui-pro/views#ListViewsConfigBridge',
        clientProps: { config: JSON.stringify(listViewsConfigMap) },
      },
    ]

    return config
  }
}

/** Date fields the calendar must never pick on its own. */
const SYSTEM_DATE_FIELDS = ['updatedAt', 'createdAt', 'lockUntil', 'resetPasswordExpiration']

type DataField = { field: Field & { name: string }; editable: boolean }

/** Whether the admin form would not let a user change this field. */
function isLocked(field: Field): boolean {
  const { admin, hidden, virtual } = field as {
    admin?: { disabled?: boolean; hidden?: boolean; readOnly?: boolean }
    hidden?: boolean
    virtual?: boolean | string
  }
  return !!(admin?.disabled || admin?.hidden || admin?.readOnly || hidden || virtual)
}

/**
 * The fields stored at the top level of a document, looking through the containers
 * that do not nest data. A locked container locks its children.
 */
function dataFields(fields: Field[], editable = true): DataField[] {
  return fields.flatMap((field): DataField[] => {
    const open = editable && !isLocked(field)
    if ('name' in field) return [{ field, editable: open }]
    const children =
      field.type === 'tabs'
        ? field.tabs.flatMap((tab) => ('name' in tab ? [] : tab.fields))
        : 'fields' in field
          ? field.fields
          : []
    return dataFields(children, open)
  })
}

function isContentDateField({ field }: DataField): boolean {
  return field.type === 'date' && !SYSTEM_DATE_FIELDS.includes(field.name)
}

/**
 * The date field the calendar groups on and writes to: `calendarConfig.dateField`,
 * else `cardConfig.subtitleField`, else the first editable content date field. A
 * named field known not to be a date is skipped; a named date that is locked is
 * shown read-only. `createdAt` means read-only.
 */
function resolveCalendarConfig(collection: CollectionConfig, viewConfig: CollectionViewConfig) {
  const { calendarConfig, cardConfig } = viewConfig
  const fields = dataFields(collection.fields || [])
  const find = (name: string) => fields.find(({ field }) => field.name === name)

  // A field this module cannot see (nested, or added by a later plugin) is trusted.
  const declared = [calendarConfig?.dateField, cardConfig?.subtitleField].find(
    (name) => name && (find(name)?.field.type ?? 'date') === 'date',
  )
  const detected = fields.find((f) => f.editable && isContentDateField(f))?.field.name

  return {
    ...calendarConfig,
    dateField: declared || detected || 'createdAt',
    readOnly: declared ? find(declared)?.editable === false : false,
  }
}

/**
 * The kanban's status field and its columns: `kanbanConfig.columns`, else the
 * options of the field, so that an empty column is still there to drop onto.
 */
function resolveKanbanConfig(collection: CollectionConfig, viewConfig: CollectionViewConfig) {
  const statusField = viewConfig.kanbanConfig?.statusField || '_status'
  const field = dataFields(collection.fields || []).find((f) => f.field.name === statusField)?.field
  const options =
    field && 'options' in field
      ? field.options.map((option) => (typeof option === 'string' ? option : option.value))
      : statusField === '_status'
        ? ['draft', 'published']
        : undefined

  return { statusField, columns: viewConfig.kanbanConfig?.columns || options }
}

/**
 * Auto-detect appropriate view modes based on collection fields.
 */
function autoDetectViews(collection: CollectionConfig): CollectionViewConfig | undefined {
  const views: ViewMode[] = ['table']
  let cardConfig: CollectionViewConfig['cardConfig']
  let kanbanConfig: CollectionViewConfig['kanbanConfig']

  const isUpload = !!collection.upload
  const fields = collection.fields || []

  // Detect image/title/status fields
  let hasImageField = false
  let statusField: string | undefined
  let titleField: string | undefined

  for (const field of fields) {
    if (!('name' in field)) continue

    // Image detection
    if (field.type === 'upload' || field.name === 'heroImage' || field.name === 'image' || field.name === 'thumbnail') {
      hasImageField = true
    }

    // Status detection
    if (field.type === 'select' && (field.name === 'status' || field.name === '_status')) {
      statusField = field.name
    }

    // Title detection (first text field that looks like a title)
    if (!titleField && field.type === 'text' && (field.name === 'title' || field.name === 'name' || field.name === 'subject')) {
      titleField = field.name
    }
  }

  // Upload collections → gallery
  if (isUpload) {
    views.push('gallery')
  }

  // Collections with images → cards
  if (hasImageField || titleField) {
    views.push('cards')
    cardConfig = {
      titleField: titleField || collection.admin?.useAsTitle,
      imageField: hasImageField ? 'heroImage' : undefined,
      statusField: statusField || '_status',
    }
  }

  // Collections with status field → kanban
  if (statusField) {
    views.push('kanban')
    kanbanConfig = {
      statusField,
    }
  }

  // Collections with explicit date fields → calendar (skip uploads — makes no sense)
  if (dataFields(fields).some(isContentDateField) && !isUpload) {
    views.push('calendar')
  }

  // Only return if we found more than just 'table'
  if (views.length <= 1) return undefined

  return {
    views,
    defaultView: 'table',
    cardConfig,
    kanbanConfig,
  }
}
