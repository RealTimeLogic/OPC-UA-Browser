import {
  LocalizedText,
  NodeId,
  VariantType,
  type EventFieldList,
  type EventSelectClause,
  type Variant,
} from 'opcua-client'

export const EVENT_FIELD_DEFINITIONS = [
  { key: 'eventId', label: 'EventId', clause: 'EventId' },
  { key: 'eventType', label: 'EventType', clause: 'EventType' },
  { key: 'sourceNode', label: 'SourceNode', clause: 'SourceNode' },
  { key: 'sourceName', label: 'SourceName', clause: 'SourceName' },
  { key: 'time', label: 'Time', clause: 'Time' },
  { key: 'receiveTime', label: 'ReceiveTime', clause: 'ReceiveTime' },
  { key: 'message', label: 'Message', clause: 'Message' },
  { key: 'severity', label: 'Severity', clause: 'Severity' },
] as const satisfies ReadonlyArray<{
  key: string
  label: string
  clause: EventSelectClause
}>

export const EVENT_SELECT_CLAUSES: readonly EventSelectClause[] =
  EVENT_FIELD_DEFINITIONS.map(({ clause }) => clause)

export type EventFieldValue = {
  key: (typeof EVENT_FIELD_DEFINITIONS)[number]['key']
  label: string
  variant: Variant | undefined
}

export type ParsedEventFields = {
  eventId: Uint8Array | null
  eventIdHex: string | null
  eventType: string | null
  sourceNode: string | null
  sourceName: string | null
  time: Date | null
  receiveTime: Date | null
  message: string | null
  messageLocale: string | null
  severity: number | null
  fields: readonly EventFieldValue[]
}

function scalarValue(variant: Variant | undefined): unknown {
  if (variant === undefined || variant.IsArray || variant.Type === VariantType.Null) {
    return null
  }

  return variant.Value
}

function nodeIdValue(variant: Variant | undefined): string | null {
  const value = scalarValue(variant)
  if (value instanceof NodeId || typeof value === 'string') {
    return value.toString()
  }

  return null
}

function dateValue(variant: Variant | undefined): Date | null {
  const value = scalarValue(variant)
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value
  }

  if (variant?.Type === VariantType.DateTime &&
      (typeof value === 'number' || typeof value === 'string')) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  return null
}

function textValue(variant: Variant | undefined): {
  text: string | null
  locale: string | null
} {
  const value = scalarValue(variant)
  if (value instanceof LocalizedText) {
    return { text: value.Text, locale: value.Locale }
  }

  if (value !== null && typeof value === 'object' && 'Text' in value) {
    const localized = value as { Text?: unknown; Locale?: unknown }
    return {
      text: typeof localized.Text === 'string' ? localized.Text : null,
      locale: typeof localized.Locale === 'string' ? localized.Locale : null,
    }
  }

  return {
    text: typeof value === 'string' ? value : null,
    locale: null,
  }
}

function byteStringValue(variant: Variant | undefined): Uint8Array | null {
  const value = scalarValue(variant)
  return value instanceof Uint8Array ? value : null
}

export function bytesToHex(value: Uint8Array): string {
  return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Decode an EventFieldList using the exact order used by EVENT_SELECT_CLAUSES.
 * OPC UA does not carry field names in a notification: EventFields[i] is the
 * result of SelectClauses[i].
 */
export function parseEventFields(event: EventFieldList): ParsedEventFields {
  const variants = event.EventFields ?? []
  const eventId = byteStringValue(variants[0])
  const message = textValue(variants[6])
  const sourceName = scalarValue(variants[3])
  const severity = scalarValue(variants[7])

  return {
    eventId,
    eventIdHex: eventId === null ? null : bytesToHex(eventId),
    eventType: nodeIdValue(variants[1]),
    sourceNode: nodeIdValue(variants[2]),
    sourceName: typeof sourceName === 'string' ? sourceName : null,
    time: dateValue(variants[4]),
    receiveTime: dateValue(variants[5]),
    message: message.text,
    messageLocale: message.locale,
    severity: typeof severity === 'number' ? severity : null,
    fields: EVENT_FIELD_DEFINITIONS.map((definition, index) => ({
      key: definition.key,
      label: definition.label,
      variant: variants[index],
    })),
  }
}

function jsonValue(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'bigint' ? item.toString() : item,
  )
}

export function formatEventValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '—'
  }
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (value instanceof NodeId) {
    return value.toString()
  }
  if (value instanceof LocalizedText) {
    return value.Text ?? ''
  }
  if (value instanceof Uint8Array) {
    return bytesToHex(value)
  }
  if (Array.isArray(value)) {
    return value.map(formatEventValue).join(', ')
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
