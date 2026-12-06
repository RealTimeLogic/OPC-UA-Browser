import {
  type DataChangeNotification,
  type DataValue,
  type ExtensionObject,
  type MonitoredItemNotification,
} from 'opcua-client'

function jsonValue(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'bigint') {
      return item.toString()
    }

    return item
  })
}

export function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null'
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (value instanceof Uint8Array) {
    return Array.from(value, (item) => item.toString(16).padStart(2, '0')).join(
      ' ',
    )
  }

  if (typeof value === 'object') {
    try {
      return jsonValue(value)
    } catch {
      return String(value)
    }
  }

  return String(value)
}

export function formatDataValue(dataValue: DataValue | undefined): string {
  if (dataValue === undefined) {
    return 'Waiting for data'
  }

  return formatValue(dataValue.Value)
}

export function dataChangeNotifications(
  notificationData: ExtensionObject[] | null | undefined,
): MonitoredItemNotification[] {
  const notifications: MonitoredItemNotification[] = []

  if (notificationData === null || notificationData === undefined) {
    return notifications
  }

  for (const extensionObject of notificationData) {
    const body = extensionObject.Body as Partial<DataChangeNotification> | null
    if (body === null || !Array.isArray(body.MonitoredItems)) {
      continue
    }

    notifications.push(...body.MonitoredItems)
  }

  return notifications
}
