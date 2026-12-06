import { getCertificateApplicationUri, type UacpClientSecurity } from 'opcua-client'

export type ClientKeySize = 2048 | 3072 | 4096

export type ClientIdentity = UacpClientSecurity & {
  certificate: Uint8Array
  privateKey: Uint8Array
  applicationUri: string
  keySize: ClientKeySize
  createdAt: string
  expiresAt: string
}

type IdentityStorage = Pick<Storage, 'getItem' | 'setItem'>

type StoredClientIdentity = {
  version: 1
  certificate: string
  privateKey: string
  applicationUri: string
  keySize: ClientKeySize
  createdAt: string
  expiresAt: string
}

export const CLIENT_IDENTITY_STORAGE_KEY = 'opcua.client.identity.v1'
export const DEFAULT_CLIENT_KEY_SIZE: ClientKeySize = 2048

const cryptoProvider = globalThis.crypto
const textEncoder = new TextEncoder()
const VALIDITY_DAYS = 730

function requireCrypto (): Crypto {
  if (cryptoProvider?.subtle === undefined) throw new Error('Web Crypto API is not available')
  return cryptoProvider
}

function concat (...parts: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.byteLength, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.byteLength
  }
  return result
}

function arrayBuffer (data: Uint8Array): ArrayBuffer {
  return Uint8Array.from(data).buffer
}

function derLength (length: number): Uint8Array {
  if (length < 0x80) return Uint8Array.of(length)
  const bytes: number[] = []
  for (let value = length; value > 0; value >>>= 8) bytes.unshift(value & 0xFF)
  return Uint8Array.of(0x80 | bytes.length, ...bytes)
}

function der (tag: number, content: Uint8Array): Uint8Array {
  return concat(Uint8Array.of(tag), derLength(content.byteLength), content)
}

function sequence (...values: readonly Uint8Array[]): Uint8Array {
  return der(0x30, concat(...values))
}

function oid (...arcs: readonly number[]): Uint8Array {
  if (arcs.length < 2 || (arcs[0] ?? 3) > 2 || (arcs[1] ?? 40) > 39) throw new Error('Invalid OID')
  const bytes = [(arcs[0] ?? 0) * 40 + (arcs[1] ?? 0)]
  for (const arc of arcs.slice(2)) {
    if (!Number.isSafeInteger(arc) || arc < 0) throw new Error('Invalid OID')
    const encoded = [arc & 0x7F]
    for (let value = Math.floor(arc / 128); value > 0; value = Math.floor(value / 128)) {
      encoded.unshift(0x80 | (value & 0x7F))
    }
    bytes.push(...encoded)
  }
  return der(0x06, Uint8Array.from(bytes))
}

function positiveInteger (value: Uint8Array): Uint8Array {
  let offset = 0
  while (offset < value.byteLength - 1 && value[offset] === 0) offset++
  const bytes = value.subarray(offset)
  return der(0x02, (bytes[0] ?? 0) >= 0x80 ? concat(Uint8Array.of(0), bytes) : bytes)
}

function utcTime (date: Date): Uint8Array {
  const twoDigits = (value: number): string => value.toString().padStart(2, '0')
  const value = `${twoDigits(date.getUTCFullYear() % 100)}${twoDigits(date.getUTCMonth() + 1)}` +
    `${twoDigits(date.getUTCDate())}${twoDigits(date.getUTCHours())}${twoDigits(date.getUTCMinutes())}` +
    `${twoDigits(date.getUTCSeconds())}Z`
  return der(0x17, textEncoder.encode(value))
}

function extension (extensionOid: Uint8Array, value: Uint8Array, critical = false): Uint8Array {
  return sequence(
    extensionOid,
    ...(critical ? [der(0x01, Uint8Array.of(0xFF))] : []),
    der(0x04, value)
  )
}

function distinguishedName (): Uint8Array {
  return sequence(
    der(0x31, sequence(
      oid(2, 5, 4, 3),
      der(0x0C, textEncoder.encode('RealtimeLogic OPC UA Browser'))
    ))
  )
}

function signatureAlgorithm (): Uint8Array {
  return sequence(oid(1, 2, 840, 113549, 1, 1, 11), der(0x05, new Uint8Array()))
}

function randomApplicationUri (crypto: Crypto): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `urn:realtimelogic:opcua-browser:${id}`
}

function certificateExtensions (applicationUri: string): Uint8Array {
  const basicConstraints = extension(oid(2, 5, 29, 19), sequence(), true)
  const keyUsage = extension(oid(2, 5, 29, 15), der(0x03, Uint8Array.of(4, 0xF0)), true)
  const extendedKeyUsage = extension(
    oid(2, 5, 29, 37),
    sequence(oid(1, 3, 6, 1, 5, 5, 7, 3, 2))
  )
  const subjectAlternativeName = extension(
    oid(2, 5, 29, 17),
    sequence(der(0x86, textEncoder.encode(applicationUri)))
  )
  return der(0xA3, sequence(basicConstraints, keyUsage, extendedKeyUsage, subjectAlternativeName))
}

function validateKeySize (keySize: number): asserts keySize is ClientKeySize {
  if (keySize !== 2048 && keySize !== 3072 && keySize !== 4096) {
    throw new Error(`Unsupported RSA key size ${keySize}; expected 2048, 3072 or 4096`)
  }
}

export async function generateClientIdentity (
  keySize: ClientKeySize = DEFAULT_CLIENT_KEY_SIZE
): Promise<ClientIdentity> {
  validateKeySize(keySize)
  const crypto = requireCrypto()
  const keys = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: keySize,
    publicExponent: Uint8Array.of(1, 0, 1),
    hash: 'SHA-256'
  }, true, ['sign', 'verify'])
  const [spki, pkcs8] = await Promise.all([
    crypto.subtle.exportKey('spki', keys.publicKey),
    crypto.subtle.exportKey('pkcs8', keys.privateKey)
  ])

  const now = new Date()
  const notBefore = new Date(now.getTime() - 5 * 60 * 1000)
  const notAfter = new Date(now.getTime() + VALIDITY_DAYS * 24 * 60 * 60 * 1000)
  const applicationUri = randomApplicationUri(crypto)
  const serial = crypto.getRandomValues(new Uint8Array(20))
  serial[0] = (serial[0] ?? 0) & 0x7F
  const name = distinguishedName()
  const algorithm = signatureAlgorithm()
  const tbsCertificate = sequence(
    der(0xA0, der(0x02, Uint8Array.of(2))),
    positiveInteger(serial),
    algorithm,
    name,
    sequence(utcTime(notBefore), utcTime(notAfter)),
    name,
    new Uint8Array(spki),
    certificateExtensions(applicationUri)
  )
  const signature = await crypto.subtle.sign(
    { name: 'RSASSA-PKCS1-v1_5' },
    keys.privateKey,
    arrayBuffer(tbsCertificate)
  )
  const certificate = sequence(
    tbsCertificate,
    algorithm,
    der(0x03, concat(Uint8Array.of(0), new Uint8Array(signature)))
  )

  return {
    certificate,
    privateKey: new Uint8Array(pkcs8),
    applicationUri,
    keySize,
    createdAt: now.toISOString(),
    expiresAt: notAfter.toISOString()
  }
}

function encodeBase64 (data: Uint8Array): string {
  let binary = ''
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBase64 (value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

function storeIdentity (storage: IdentityStorage, identity: ClientIdentity): void {
  const stored: StoredClientIdentity = {
    version: 1,
    certificate: encodeBase64(identity.certificate),
    privateKey: encodeBase64(identity.privateKey),
    applicationUri: identity.applicationUri,
    keySize: identity.keySize,
    createdAt: identity.createdAt,
    expiresAt: identity.expiresAt
  }
  storage.setItem(CLIENT_IDENTITY_STORAGE_KEY, JSON.stringify(stored))
}

async function loadIdentity (storage: IdentityStorage): Promise<ClientIdentity | null> {
  const value = storage.getItem(CLIENT_IDENTITY_STORAGE_KEY)
  if (value === null) return null
  try {
    const stored = JSON.parse(value) as Partial<StoredClientIdentity>
    if (stored.version !== 1 || typeof stored.certificate !== 'string' || typeof stored.privateKey !== 'string' ||
      typeof stored.applicationUri !== 'string' || typeof stored.keySize !== 'number' ||
      typeof stored.createdAt !== 'string' || typeof stored.expiresAt !== 'string') return null
    validateKeySize(stored.keySize)
    const identity: ClientIdentity = {
      certificate: decodeBase64(stored.certificate),
      privateKey: decodeBase64(stored.privateKey),
      applicationUri: stored.applicationUri,
      keySize: stored.keySize,
      createdAt: stored.createdAt,
      expiresAt: stored.expiresAt
    }
    const certificateUri = await getCertificateApplicationUri(identity.certificate)
    if (certificateUri !== identity.applicationUri || Date.parse(identity.expiresAt) <= Date.now()) return null
    await requireCrypto().subtle.importKey(
      'pkcs8',
      arrayBuffer(identity.privateKey),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    )
    return identity
  } catch {
    return null
  }
}

export async function getOrCreateClientIdentity (
  storage: IdentityStorage = globalThis.localStorage,
  keySize: ClientKeySize = DEFAULT_CLIENT_KEY_SIZE
): Promise<ClientIdentity> {
  const existing = await loadIdentity(storage)
  if (existing !== null) return existing
  return await regenerateClientIdentity(storage, keySize)
}

export async function regenerateClientIdentity (
  storage: IdentityStorage = globalThis.localStorage,
  keySize: ClientKeySize = DEFAULT_CLIENT_KEY_SIZE
): Promise<ClientIdentity> {
  const identity = await generateClientIdentity(keySize)
  storeIdentity(storage, identity)
  return identity
}
