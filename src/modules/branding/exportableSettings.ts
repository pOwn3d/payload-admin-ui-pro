/**
 * Webhook URLs are credentials: an exported configuration, meant to be copied
 * around, leaves them out. The rules themselves are kept, with their row ids, so
 * re-importing on the same site keeps the stored URLs.
 */
export function withoutWebhookUrls(settings: Record<string, unknown>): Record<string, unknown> {
  const activityConfig = settings.activityConfig as { notificationRules?: unknown } | undefined
  const rules = activityConfig?.notificationRules
  if (!Array.isArray(rules)) return settings

  return {
    ...settings,
    activityConfig: {
      ...activityConfig,
      notificationRules: rules.map(({ webhookUrl: _webhookUrl, ...rule }) => rule),
    },
  }
}
