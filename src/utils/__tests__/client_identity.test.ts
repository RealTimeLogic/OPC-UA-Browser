import { createPrivateKey, X509Certificate } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  CLIENT_IDENTITY_STORAGE_KEY,
  generateClientIdentity,
  getOrCreateClientIdentity,
  regenerateClientIdentity
} from '../client_identity'

class MemoryStorage {
  private readonly values = new Map<string, string>()

  getItem (key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem (key: string, value: string): void {
    this.values.set(key, value)
  }
}

describe('browser OPC UA client identity', () => {
  it('generates a valid self-signed RSA-2048 certificate by default', async () => {
    const identity = await generateClientIdentity()
    const certificate = new X509Certificate(identity.certificate)
    const privateKey = createPrivateKey({ key: Buffer.from(identity.privateKey), format: 'der', type: 'pkcs8' })

    expect(certificate.verify(certificate.publicKey)).toBe(true)
    expect(certificate.checkPrivateKey(privateKey)).toBe(true)
    expect(certificate.publicKey.asymmetricKeyDetails?.modulusLength).toBe(2048)
    expect(certificate.subjectAltName).toContain(`URI:${identity.applicationUri}`)
    expect(certificate.ca).toBe(false)
    expect(identity.keySize).toBe(2048)
  })

  it('allows a non-default supported key size', async () => {
    const identity = await generateClientIdentity(3072)
    const certificate = new X509Certificate(identity.certificate)

    expect(certificate.publicKey.asymmetricKeyDetails?.modulusLength).toBe(3072)
    expect(identity.keySize).toBe(3072)
  })

  it('reuses the identity stored for the browser profile', async () => {
    const storage = new MemoryStorage()
    const first = await getOrCreateClientIdentity(storage)
    const second = await getOrCreateClientIdentity(storage)

    expect(second.certificate).toEqual(first.certificate)
    expect(second.privateKey).toEqual(first.privateKey)
    expect(second.applicationUri).toBe(first.applicationUri)
  })

  it('replaces the certificate and key when regenerated', async () => {
    const storage = new MemoryStorage()
    const first = await getOrCreateClientIdentity(storage)
    const second = await regenerateClientIdentity(storage)

    expect(second.certificate).not.toEqual(first.certificate)
    expect(second.privateKey).not.toEqual(first.privateKey)
    expect(second.applicationUri).not.toBe(first.applicationUri)
  })

  it('recovers from invalid stored data', async () => {
    const storage = new MemoryStorage()
    storage.setItem(CLIENT_IDENTITY_STORAGE_KEY, '{"version":1,"certificate":"invalid"}')

    const identity = await getOrCreateClientIdentity(storage)

    expect(new X509Certificate(identity.certificate).verify(
      new X509Certificate(identity.certificate).publicKey
    )).toBe(true)
  })
})
