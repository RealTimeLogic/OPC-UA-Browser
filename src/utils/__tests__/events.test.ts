import { describe, expect, it } from 'vitest'
import {
  LocalizedText,
  NodeId,
  Variant,
  VariantType,
  type EventFieldList,
} from 'opcua-client'
import {
  EVENT_SELECT_CLAUSES,
  bytesToHex,
  formatEventValue,
  parseEventFields,
} from '../events'

describe('event field helpers', () => {
  it('maps EventFields using the exact SelectClause order', () => {
    const event: EventFieldList = {
      ClientHandle: 7,
      EventFields: [
        new Variant(Uint8Array.of(0x01, 0xaf), VariantType.ByteString),
        new Variant(new NodeId('i=2091'), VariantType.NodeId),
        new Variant(new NodeId('i=2253'), VariantType.NodeId),
        new Variant('Server', VariantType.String),
        new Variant(new Date('2026-09-04T10:00:00.000Z')),
        new Variant(new Date('2026-09-04T10:00:01.000Z')),
        new Variant(new LocalizedText('Session activated', 'en')),
        new Variant(700, VariantType.UInt16),
      ],
    }

    const parsed = parseEventFields(event)

    expect(EVENT_SELECT_CLAUSES).toEqual([
      'EventId',
      'EventType',
      'SourceNode',
      'SourceName',
      'Time',
      'ReceiveTime',
      'Message',
      'Severity',
    ])
    expect(parsed).toMatchObject({
      eventIdHex: '01af',
      eventType: 'i=2091',
      sourceNode: 'i=2253',
      sourceName: 'Server',
      message: 'Session activated',
      messageLocale: 'en',
      severity: 700,
    })
    expect(parsed.time?.toISOString()).toBe('2026-09-04T10:00:00.000Z')
    expect(parsed.receiveTime?.toISOString()).toBe(
      '2026-09-04T10:00:01.000Z',
    )
  })

  it('preserves field positions when optional values are missing', () => {
    const parsed = parseEventFields({ ClientHandle: 1, EventFields: null })

    expect(parsed.eventId).toBeNull()
    expect(parsed.message).toBeNull()
    expect(parsed.severity).toBeNull()
    expect(parsed.fields).toHaveLength(EVENT_SELECT_CLAUSES.length)
    expect(parsed.fields.every((field) => field.variant === undefined)).toBe(
      true,
    )
  })

  it('formats identifiers, bytes, localized text and structured values', () => {
    expect(bytesToHex(Uint8Array.of(0, 15, 255))).toBe('000fff')
    expect(formatEventValue(new NodeId('ns=2;s=Source'))).toBe(
      'ns=2;s=Source',
    )
    expect(formatEventValue(new LocalizedText('Message', 'en'))).toBe(
      'Message',
    )
    expect(formatEventValue({ count: 42n })).toBe('{"count":"42"}')
  })
})
