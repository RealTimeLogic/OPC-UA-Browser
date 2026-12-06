import { describe, expect, it } from 'vitest'
import { DataValue, ExtensionObject, Variant, VariantType } from 'opcua-client'
import {
  dataChangeNotifications,
  formatDataValue,
  formatValue,
} from '../subscriptions'

describe('subscription value helpers', () => {
  it('formats common OPC UA values for the observed-values table', () => {
    expect(formatValue(new Date('2026-08-26T10:00:00.000Z'))).toBe(
      '2026-08-26T10:00:00.000Z',
    )
    expect(formatValue(Uint8Array.of(0, 15, 255))).toBe('00 0f ff')
    expect(formatValue({ count: 42n })).toBe('{"count":"42"}')
    expect(formatDataValue(undefined)).toBe('Waiting for data')
  })

  it('formats the value contained in a DataValue', () => {
    const value = new DataValue(new Variant('running', VariantType.String))

    expect(formatDataValue(value)).toBe('running')
  })

  it('collects monitored-item notifications and ignores other extension objects', () => {
    const value = new DataValue(new Variant(42, VariantType.Int32))
    const notificationData = [
      new ExtensionObject('i=811', {
        MonitoredItems: [{ ClientHandle: 7, Value: value }],
        DiagnosticInfos: [],
      }),
      new ExtensionObject('i=0'),
    ]

    expect(dataChangeNotifications(notificationData)).toEqual([
      { ClientHandle: 7, Value: value },
    ])
  })

  it('handles null Publish notification data from a keep-alive', () => {
    expect(dataChangeNotifications(null)).toEqual([])
  })
})
