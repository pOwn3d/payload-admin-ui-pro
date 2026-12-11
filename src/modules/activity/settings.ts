/**
 * The journal settings an administrator edits in the panel. Read each time they
 * matter, so a change applies without a restart.
 */

export interface SettingsPayload {
  findGlobal: (args: { slug: string; depth?: number; overrideAccess?: boolean }) => Promise<unknown>
}

export interface ActivitySettings {
  retentionDays?: number | null
  trackFields?: boolean | null
}

export async function readActivitySettings(payload: SettingsPayload): Promise<ActivitySettings> {
  const settings = (await payload.findGlobal({
    slug: 'aup-settings',
    depth: 0,
    overrideAccess: true,
  })) as { activityConfig?: ActivitySettings } | null
  return settings?.activityConfig ?? {}
}

/**
 * Retention set in the panel, else the plugin config. A failed read throws: a
 * purge must not guess how much history to delete.
 */
export async function resolveRetentionDays(
  payload: SettingsPayload,
  fallback: number,
): Promise<number> {
  const { retentionDays } = await readActivitySettings(payload)
  return typeof retentionDays === 'number' ? retentionDays : fallback
}

/** A failed read records no field name, and never breaks the write being logged. */
export async function tracksFieldNames(
  payload: SettingsPayload,
  fallback: boolean,
): Promise<boolean> {
  try {
    const { trackFields } = await readActivitySettings(payload)
    return typeof trackFields === 'boolean' ? trackFields : fallback
  } catch {
    return false
  }
}
