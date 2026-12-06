import { describe, expect, it } from 'vitest'
import { getDefaultServerUrl } from '../ConnectionDialog'

describe('getDefaultServerUrl', () => {
  it('uses the page hostname instead of a hard-coded server', () => {
    expect(getDefaultServerUrl('browser.example.test')).toBe('opc.tcp://browser.example.test:4841')
  })
})
